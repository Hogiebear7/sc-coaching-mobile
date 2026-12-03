import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";

// Treatments at a workplace gym (physio, massage, barber and so on). Mirrors MemberTreatmentsView in the main repo's lib/treatments.ts; the server
// decides who sees what, what it costs and what a cancellation refunds.
export interface Treatment {
  id: string;
  name: string;
  providerName: string;
  description: string | null;
  location: string | null;
  isOnline: boolean;
  colour: string | null;
  durationMins: number;
  priceCents: number;
  freeLimit: { count: number; period: string } | null;
  days: { date: string; times: string[] }[];
}

export interface Appointment {
  id: string;
  name: string;
  providerName: string;
  startsAt: string;
  label: string;
  durationMins: number;
  location: string | null;
  priceCents: number;
  status: "held" | "booked" | "cancelled";
  refundIfCancelled: boolean;
  paid: boolean;
  refund: string | null | undefined;
  upcoming: boolean;
}

export interface WorkplaceQuestion {
  id: string;
  label: string;
  type: "text" | "choice";
  options: string[];
}

export interface TreatmentsData {
  gymName: string;
  noticeHours: number;
  policyNote: string;
  hasDetails: boolean;
  treatments: Treatment[];
  appointments: Appointment[];
  /** Set while the gym still needs this person's details, before anything can be booked. */
  detailsForm: { questions: WorkplaceQuestion[]; warning: string } | null;
}

interface ActionResponse {
  success: boolean;
  message: string;
  data?: { checkoutUrl: string | null };
}

export function useTreatments() {
  return useQuery({
    queryKey: ["treatments"],
    queryFn: () => apiFetch<{ success: true; data: TreatmentsData | null }>("/api/mobile/treatments").then((r) => r.data),
    // While a payment is being confirmed, look again every few seconds so the appointment appears by itself.
    refetchInterval: (query) => (query.state.data?.appointments.some((a) => a.status === "held") ? 5000 : false),
  });
}

function useTreatmentAction<T>(path: string, body: (vars: T) => unknown) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: T) => apiFetch<ActionResponse>(path, { method: "POST", body: body(vars) }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["treatments"] });
      qc.invalidateQueries({ queryKey: ["schedule"] });
    },
  });
}

export const useBookTreatment = () =>
  useTreatmentAction("/api/treatments/book", (v: { treatmentId: string; date: string; startTime: string; priceCents: number }) => ({ ...v, fromApp: true }));

export const useCancelAppointment = () => useTreatmentAction("/api/treatments/cancel", (bookingId: string) => ({ bookingId }));

export const useConfirmDetails = () => useTreatmentAction("/api/workplace/details", (v: { answers: Record<string, string>; agreed: boolean }) => v);

export const euro = (cents: number) => (cents === 0 ? "Free" : `€${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`);

export function cancellationRule(noticeHours: number): string {
  return noticeHours === 0
    ? "Cancel any time before it starts for a full refund."
    : `Cancel at least ${noticeHours} hour${noticeHours === 1 ? "" : "s"} before for a full refund. Later cancellations and missed appointments aren't refunded.`;
}
