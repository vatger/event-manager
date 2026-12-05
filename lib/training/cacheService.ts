import axios from 'axios'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { invalidateAllCaches } from '../cache/cacheManager'

type SoloApiItem = {
  id: number
  userCid: number
  position: string
  facility?: number
  mentor: number
  positionDays: number
  expireAt: string
  createdAt: string
}

type EndorsementApiItem = {
  id: number
  userCid: number
  position: string
  facility?: number
  createdAt: string
}

type FamiliarizationApiItem = {
  vatsim_id: string
  sector: string
  fir: string
}

function requireEnv(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name}`)
  return v
}

/**
 * Wartezeit vor dem 2. und 3. Versuch. Bewusst lang: Nach dem 504 des Proxys
 * rechnet das Trainingssystem weiter und füllt seinen Moodle-Cache (10 min).
 * Erst wenn es damit fertig ist, kommt die nächste Anfrage schnell durch.
 */
const RETRY_DELAYS_MS = [30_000, 90_000]
/** Einzelner Versuch; der Proxy des Trainingssystems bricht meist schon vorher mit 504 ab */
const REQUEST_TIMEOUT_MS = 60_000

/**
 * Lohnt sich ein neuer Versuch? Ja bei Netzwerkfehlern, Timeouts und
 * 502/503/504 – also wenn der Dienst nur zu langsam oder kurz weg war.
 * Nein bei 4xx (Token, URL), das wird durch Wiederholen nicht besser.
 */
function isRetryable(err: unknown): boolean {
  if (!axios.isAxiosError(err)) return false
  const status = err.response?.status
  if (status === undefined) return true
  return status === 502 || status === 503 || status === 504
}

function describeError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    return err.response ? `HTTP ${err.response.status}` : (err.code ?? err.message)
  }
  return err instanceof Error ? err.message : String(err)
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Holt eine Liste vom Trainingssystem, mit bis zu zwei Wiederholungen (nach 30 s und 90 s).
 *
 * Die Familiarisierungen prüfen dort seit den Subfamiliarisierungen bei jedem
 * Aufruf Moodle-Abschlüsse; mit kaltem Moodle-Cache läuft das in den 504 des
 * Proxys. Der Fehlversuch wärmt den Cache aber an, ein zweiter klappt meist.
 */
export async function fetchTrainingList<T>(
  url: string,
  headers: Record<string, string>,
  delays: number[] = RETRY_DELAYS_MS
): Promise<T[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      const resp = await axios.get<{ data: T[] }>(url, { headers, timeout: REQUEST_TIMEOUT_MS })
      if (!Array.isArray(resp.data?.data)) throw new Error('Antwort ohne data-Liste')
      return resp.data.data
    } catch (err) {
      if (attempt >= delays.length || !isRetryable(err)) {
        const tries = attempt + 1
        throw new Error(`${describeError(err)}${tries > 1 ? ` nach ${tries} Versuchen` : ''}`)
      }
      console.warn(`[TrainingCache] ${describeError(err)}, neuer Versuch in ${delays[attempt] / 1000}s`)
      await sleep(delays[attempt])
    }
  }
}

export type TrainingSource = 'solos' | 'endorsements' | 'familiarizations'

const SOURCE_LABEL: Record<TrainingSource, string> = {
  solos: 'Solos',
  endorsements: 'Endorsements',
  familiarizations: 'Familiarisierungen',
}

export class TrainingCacheRefreshError extends Error {
  constructor(
    public readonly failed: Partial<Record<TrainingSource, string>>,
    public readonly updated: Partial<Record<TrainingSource, number>>
  ) {
    const failedText = Object.entries(failed)
      .map(([k, v]) => `${SOURCE_LABEL[k as TrainingSource]}: ${v}`)
      .join('; ')
    const updatedText = Object.keys(updated).map(k => SOURCE_LABEL[k as TrainingSource]).join(', ')
    super(
      `Trainingssystem nicht vollständig abrufbar (${failedText}). ` +
        (updatedText ? `Aktualisiert: ${updatedText}; der Rest behält den alten Stand.` : 'Der alte Stand bleibt erhalten.')
    )
    this.name = 'TrainingCacheRefreshError'
  }
}

/**
 * Aktualisiert Solos, Endorsements und Familiarisierungen aus dem Trainingssystem.
 *
 * Jede Quelle wird für sich ersetzt: Fällt eine aus, bleibt nur deren alter
 * Stand stehen, die anderen werden trotzdem aktualisiert. Danach wirft die
 * Funktion einen TrainingCacheRefreshError, damit Cron-Übersicht und Admin-
 * Knopf den Fehler zeigen, und lastUpdated bleibt unverändert.
 */
export async function refreshTrainingCache(options?: { retryDelaysMs?: number[] }) {
  const token = requireEnv('TRAINING_API_TOKEN')
  const solosUrl = requireEnv('TRAINING_API_SOLOS_URL')
  const endoUrl = requireEnv('TRAINING_API_ENDORSEMENTS_URL')
  const famsUrl = requireEnv('TRAINING_API_FAMILIARIZATIONS_URL')

  const headers = { Authorization: `Bearer ${token}` }
  const delays = options?.retryDelaysMs ?? RETRY_DELAYS_MS

  const [solosRes, endoRes, famsRes] = await Promise.allSettled([
    fetchTrainingList<SoloApiItem>(solosUrl, headers, delays),
    fetchTrainingList<EndorsementApiItem>(endoUrl, headers, delays),
    fetchTrainingList<FamiliarizationApiItem>(famsUrl, headers, delays),
  ])

  const now = new Date()
  const failed: Partial<Record<TrainingSource, string>> = {}
  const updated: Partial<Record<TrainingSource, number>> = {}
  const writes: Prisma.PrismaPromise<unknown>[] = []

  if (solosRes.status === 'fulfilled') {
    const rows = solosRes.value.map(s => ({
      userCID: s.userCid,
      position: s.position,
      expiry: new Date(s.expireAt),
      createdAt: new Date(s.createdAt),
      fetchedAt: now
    }))
    writes.push(prisma.trainingSoloCache.deleteMany({}), prisma.trainingSoloCache.createMany({ data: rows }))
    updated.solos = rows.length
  } else {
    failed.solos = describeError(solosRes.reason)
  }

  if (endoRes.status === 'fulfilled') {
    const rows = endoRes.value.map(e => ({
      userCID: e.userCid,
      position: e.position,
      createdAt: new Date(e.createdAt),
      fetchedAt: now
    }))
    writes.push(prisma.trainingEndorsementCache.deleteMany({}), prisma.trainingEndorsementCache.createMany({ data: rows }))
    updated.endorsements = rows.length
  } else {
    failed.endorsements = describeError(endoRes.reason)
  }

  if (famsRes.status === 'fulfilled') {
    const rows = famsRes.value.map(f => ({
      userCID: parseInt(f.vatsim_id, 10),
      sectorName: f.sector,
      sectorFir: f.fir,
      fetchedAt: now
    }))
    writes.push(
      prisma.trainingFamiliarizationCache.deleteMany({}),
      prisma.trainingFamiliarizationCache.createMany({ data: rows })
    )
    updated.familiarizations = rows.length
  } else {
    failed.familiarizations = describeError(famsRes.reason)
  }

  const complete = Object.keys(failed).length === 0
  if (complete) {
    writes.push(
      prisma.trainingCacheMetadata.upsert({
        where: { id: 1 },
        create: { id: 1, lastUpdated: now, forceUpdate: false },
        update: { lastUpdated: now, forceUpdate: false }
      })
    )
  }

  if (writes.length > 0) {
    await prisma.$transaction(writes)
    await invalidateAllCaches()
  }

  if (!complete) {
    const error = new TrainingCacheRefreshError(failed, updated)
    console.error(`[TrainingCache] ${error.message}`)
    throw error
  }

  return {
    solos: updated.solos ?? 0,
    endorsements: updated.endorsements ?? 0,
    familiarizations: updated.familiarizations ?? 0
  }
}

export async function ensureTrainingCacheFreshness(options?: { force?: boolean }) {
  const force = !!options?.force
  const meta = await prisma.trainingCacheMetadata.findFirst()
  const needsUpdate =
    force ||
    !meta ||
    meta.forceUpdate ||
    (meta.lastUpdated && Date.now() - new Date(meta.lastUpdated).getTime() > 24 * 60 * 60 * 1000)

  if (needsUpdate) {
    return refreshTrainingCache()
  }
  return null
}

export async function getCachedUserEndorsements(cid: number): Promise<string[]> {
  const rows = await prisma.trainingEndorsementCache.findMany({ where: { userCID: cid } })
  return rows.map(r => r.position)
}

export async function getCachedUserFamiliarizations(cid: number): Promise<{ familiarizations: Record<string, string[]> }> {
  const rows = await prisma.trainingFamiliarizationCache.findMany({ where: { userCID: cid } })
  const byFir: Record<string, string[]> = {}
  for (const r of rows) {
    if (!byFir[r.sectorFir]) byFir[r.sectorFir] = []
    if (!byFir[r.sectorFir].includes(r.sectorName)) byFir[r.sectorFir].push(r.sectorName)
  }
  return { familiarizations: byFir }
}

export async function getCachedUserSolos(cid: number): Promise<{ position: string; expiry: Date }[]> {
  const rows = await prisma.trainingSoloCache.findMany({ where: { userCID: cid } })
  
  return rows.map(r => ({ position: r.position, expiry: r.expiry }))
}

