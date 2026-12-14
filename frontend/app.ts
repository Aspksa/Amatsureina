type Health = { app: string; version: string; database: string; schema: number; sqlite: string };
type CoreEvent = { id: number; kind: string; message: string; created_at: string };
function element(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing element: " + id);
  return node;
}
async function request<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return await response.json() as T;
}
async function refresh(): Promise<void> {
  const button = element("refresh") as HTMLButtonElement;
  button.disabled = true;
  try {
    const [health, events] = await Promise.all([
      request<Health>("/api/health"), request<CoreEvent[]>("/api/events")
    ]);
    element("core").textContent = "Работает";
    element("db").textContent = health.database === "online" ? "Подключена · " + health.sqlite : "Недоступна";
    element("version").textContent = health.version;
    element("schema").textContent = String(health.schema);
    const list = element("events");
    list.replaceChildren(...events.map(event => {
      const row = document.createElement("li");
      row.textContent = new Date(event.created_at).toLocaleString("ru-RU") + " — " + event.message;
      return row;
    }));
    element("error").textContent = "";
  } catch (error) {
    element("core").textContent = "Недоступно";
    for (const id of ["db", "version", "schema"]) element(id).textContent = "—";
    element("events").replaceChildren();
    element("error").textContent = String(error);
  } finally { button.disabled = false; }
}
element("refresh").addEventListener("click", () => void refresh());
void refresh();
