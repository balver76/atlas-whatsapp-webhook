export async function redis(command, signal = AbortSignal.timeout(3000)) {
  const response = await fetch(process.env.KV_REST_API_URL, {
    method: "POST",
    redirect: "error",
    signal,
    headers: {
      Authorization: "Bearer " + process.env.KV_REST_API_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
  });
  if (!response.ok) throw new Error("redis_http");
  const result = await response.json();
  if (!result || result.error || !Object.hasOwn(result, "result")) {
    throw new Error("redis_protocol");
  }
  return result.result;
}

export async function unlock(key, owner) {
  await redis(["EVAL", "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0", 1, key, owner]);
}
