// 一次点击对应一次 POST；订阅方先登记结果事件，后台只同步确认任务已接收。
export default function createBackend({ emit }) {
  const jobs = new Map();
  return {
    start({ id, url, headers, body }) {
      const target = new URL(url);
      if (target.protocol !== "https:" || target.username || target.password ||
          target.search || target.hash || !/\/(?:chat\/completions|messages)$/.test(target.pathname))
        throw new Error("模型接口地址无效");
      if (!/^[a-f\d-]{36}$/i.test(id) || jobs.has(id))
        throw new Error("无效或重复的模型请求");
      const allowed = { "Content-Type": "application/json" };
      if (target.pathname.endsWith("/messages")) {
        allowed["x-api-key"] = headers["x-api-key"];
        allowed["anthropic-version"] = "2023-06-01";
      } else allowed.Authorization = headers.Authorization;

      const controller = new AbortController();
      jobs.set(id, controller);
      const timeout = setTimeout(() => controller.abort(), 60_000);
      void (async () => {
        let result;
        try {
          const response = await fetch(target, {
            method: "POST", headers: allowed, body, signal: controller.signal, redirect: "error",
          });
          result = { status: response.status, body_text: response.ok ? await response.text() : "" };
        } catch {
          result = { error: controller.signal.aborted ? "请求已取消或超时" : "无法连接模型服务，请检查 API 地址和网络" };
        } finally {
          clearTimeout(timeout);
          jobs.delete(id);
        }
        emit("model-result", { id, ...result });
      })();
      return true;
    },
    cancel({ id }) {
      jobs.get(id)?.abort();
      return true;
    },
  };
}
