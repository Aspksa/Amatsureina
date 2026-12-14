type Health = { app: string; version: string; database: string; schema: number; sqlite: string };
type Diagnostics = {score: number | null; passed: number; total: number; startup_ms: number | null; uptime_seconds: number; recovered: boolean; checks: Record<string, boolean | null>; details: Record<string, string>};
type CoreEvent = { id: number; kind: string; message: string; created_at: string };
function element(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error("Missing element: " + id);
  return node;
}
async function request<T>(path: string): Promise<T> {
  const response = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return await response.json() as T;
}
async function refresh(): Promise<void> {
  const button = element("refresh") as HTMLButtonElement;
  if (button.disabled) return;
  button.disabled = true;
  try {
    const [health, events, diag] = await Promise.all([
      request<Health>("/api/health"), request<CoreEvent[]>("/api/events"), request<Diagnostics>("/api/diagnostics")
    ]);
    element("core").textContent = "Работает";
    element("db").textContent = health.database === "online" ? "Подключена · " + health.sqlite : "Недоступна";
    element("version").textContent = health.version;
    element("schema").textContent = String(health.schema);
    element("score").textContent = diag.score === null ? "Проверка…" : diag.score + "% (" + diag.passed + "/" + diag.total + ")";
    element("startup").textContent = diag.startup_ms === null ? "—" : (diag.startup_ms / 1000).toFixed(2) + " с";
    element("uptime").textContent = Math.floor(diag.uptime_seconds / 60) + " мин " + diag.uptime_seconds % 60 + " с";
    element("recovery").textContent = diag.recovered ? "После аварии" : "Обычный запуск";
    const labels: Record<string, string> = {environment:"Среда",source:"Исходники",frontend:"Сборка",sqlite:"SQLite",backup:"Резервная копия",api:"API"};
    element("checks").replaceChildren(...Object.entries(diag.checks).map(([key, value]) => {
      const row = document.createElement("li");
      row.textContent = (labels[key] ?? key) + ": " + (value === null ? "ожидание" : value ? "OK" : "ошибка") + (diag.details[key] ? " · " + diag.details[key] : "");
      return row;
    }));
    const list = element("events");
    list.replaceChildren(...events.map(event => {
      const row = document.createElement("li");
      row.textContent = new Date(event.created_at).toLocaleString("ru-RU") + " — " + event.message;
      return row;
    }));
    element("error").textContent = "";
  } catch (error) {
    element("core").textContent = "Недоступно";
    for (const id of ["db", "version", "schema", "score", "startup", "uptime", "recovery"]) element(id).textContent = "—";
    element("events").replaceChildren();
    element("checks").replaceChildren();
    element("error").textContent = String(error);
  } finally { button.disabled = false; }
}
element("refresh").addEventListener("click", () => void refresh());
void refresh();
setInterval(() => void refresh(), 10000);
