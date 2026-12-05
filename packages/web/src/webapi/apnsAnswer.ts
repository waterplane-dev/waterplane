/** What `POST /api/push/apns` answered, read for the push switch. Only an explicit `ok: true` is a
 *  registration: a host that predates the route answers a JSON refusal, which has no `sending`. */
export function apnsAnswer(res: { ok?: boolean; sending?: boolean; why?: string } | null | undefined): { sending: boolean; why?: string } {
  if (res?.ok !== true) throw new Error("this desktop did not accept the registration");
  return { sending: res.sending !== false, ...(res.why ? { why: res.why } : {}) };
}
