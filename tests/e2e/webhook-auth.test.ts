/** #11: the webhook credential is accepted only in the Authorization header. */
import { afterAll, describe, expect, it } from "vitest";
import { api, BASE, body, IBRAHEM, unique } from "./helpers";

const created: string[] = [];
const hook = (headers: Record<string, string>, query = "") =>
  fetch(`${BASE}/api/integrations/webhook${query}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ content: "E2E webhook auth probe", originalRef: unique("E2E-hook") }),
  });

describe("webhook auth transport", () => {
  it("rejects a query-string token, accepts the same token as Bearer", async () => {
    const { token } = await body<{ token: string }>(await api("/api/integrations/token", { userId: IBRAHEM }));

    const viaQuery = await hook({}, `?token=${token}`);
    expect(viaQuery.status).toBe(401);

    const viaHeader = await hook({ authorization: `Bearer ${token}` });
    expect(viaHeader.status).toBe(201);
    created.push((await body<{ item: { id: string } }>(viaHeader)).item.id);
  });

  it("rejects an unknown Bearer token", async () => {
    expect((await hook({ authorization: "Bearer nxt_not-a-real-token" })).status).toBe(401);
  });

  afterAll(async () => {
    for (const id of created) await api(`/api/inbox/${id}`, { method: "DELETE", userId: IBRAHEM });
  });
});
