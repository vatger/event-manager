export interface Event {
    id: string;
    name: string;
    description: string;
    bannerUrl: string;
    bannerVisible: boolean;
    airports: string | string[]; // Support both single and multiple airports
    startTime: string;
    endTime: string;
    staffedStations: string[];
    signupDeadline: string;
    signupSlotMinutes?: number; // Duration of signup availability slots in minutes (15 or 30)
    registrations: number;
    /** Anzahl der N/A-Meldungen (nur in der Admin-Liste befüllt) */
    absences?: number;
    status: "PLANNING" | "SIGNUP_OPEN" | "SIGNUP_CLOSED" | "ROSTER_PUBLISHED" | "DRAFT" | "CANCELLED";
    isSignedUp?: boolean;
    /** Als N/A gemeldet („Ich bin nicht dabei“) */
    isAbsent?: boolean;
    rosterlink?: string;
    firCode: string;
    responsibles: {
        cid: number;
        name: string;
    }[];
}