import { useQuery } from "@tanstack/react-query";
import { supabase } from "./supabase";
import type { ScheduleRequest } from "./types";
import { isoDate } from "../domain";
import { PAGE_SOURCE } from "../publicSchedule";

/**
 * Horarios pedidos desde la página de clientes que siguen sin respuesta. Los de
 * días que ya pasaron no se traen: ya no hay nada que decidir.
 * La llave empieza igual que la de useData, así cualquier guardado con useSave
 * también refresca las solicitudes.
 */
export function useRequests(uid: string) {
  return useQuery({
    queryKey: ["washdog", uid, "requests"],
    refetchInterval: 30_000,
    queryFn: async (): Promise<ScheduleRequest[]> => {
      if (!supabase) throw new Error("La app no está conectada.");
      const { data, error } = await supabase
        .from("bot_alerts")
        .select("*")
        .eq("user_id", uid)
        .eq("customer_name", PAGE_SOURCE)
        .eq("status", "PENDING")
        .gte("requested_date", isoDate())
        .order("requested_date")
        .order("requested_time");
      if (error) throw error;
      return data;
    },
  });
}

export async function answerRequest(
  request: ScheduleRequest,
  status: "ACCEPTED" | "REJECTED",
) {
  if (!supabase) throw new Error("La app no está conectada.");
  const { error } = await supabase
    .from("bot_alerts")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", request.id)
    .eq("user_id", request.user_id);
  if (error) throw error;
}
