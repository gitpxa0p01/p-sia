import { NS_error } from "@x/core/client/error.ts";
import { NS_runtime, set_env_var_db } from "@x/types/env.runtime";
import { redis } from "@x/post-process/cache";
import { NS_promise } from "@x/core/client/promise.ts";
import { NS_Misc } from "@x/core/client/misc.ts";
import { PptXGenericProcessHandler } from "@x/ppt/routes/generic.ts";
import { NS_routes_c } from "@x/core/client/route.ts";
import { FfmpegV2HandleProcessData } from "@x/ff-dl/probe";
import { NS_scrape_post_processing_helper } from "@x/post-process/helper";
import { Elysia, t, type Context } from "elysia";
import { NS_general_crawl } from "@x/ppt/validator/general-crawl.ts";
import { NS_db_rc } from "@x/post-process/rc";
import { NS_date_n_time } from "@x/core/client/dates-n-time.ts";

if (process.env.run) {
  run();
}

async function run() {
  console.log(
    "Initializing application lifecycle and environment configurations..."
  );
  console.log(" ");

  await set_env_var_db();

  const rawPayload = process.env.INPUT_PAYLOAD;

  if (!rawPayload) {
    console.error("Critical Failure: Incoming client trigger payload missing.");
    console.log(" ");

    process.exit(1);
  }

  const payload = JSON.parse(rawPayload);

  console.log("PAYLOAD >>>", payload);
  console.log(" ");

  const task_payload = payload.task_payload;

  if (!NS_Misc.F_is_record(task_payload)) {
    process.exit(1);
  }

  const [E_, R_] = await NS_promise.F_catch_promise({
    promise: handle_process({ payload: task_payload })
  });

  try {
    const cache_id = task_payload.cache_id;

    if (E_) {
      console.error("WORKER:DONE E_", E_);
      console.log(" ");

      const { message } = NS_error.F_collect_error_message({ ERR: E_ });

      const [E__, R__] = await NS_promise.F_catch_promise({
        promise: (async () => {
          if (!cache_id) return;

          const [E_, R_] = await NS_promise.F_catch_promise({
            promise: NS_db_rc.upsert({
              payload: {
                id: cache_id,
                ttl: NS_date_n_time.F_duration_to_milliseconds({
                  count: 1,
                  type: "minute"
                }),
                cache: {
                  error: message
                }
              }
            })
          });

          if (E_ || !R_) {
            await redis()?.set(
              cache_id,
              {
                error: message
              },
              {
                ex: NS_date_n_time.F_duration_to_seconds({
                  count: 1,
                  type: "minute"
                })
              }
            );
          }
        })()
      });

      throw E_;
    }

    console.log("WORKER:DONE R_", R_);
    console.log(" ");

    const [E__, R__] = await NS_promise.F_catch_promise({
      promise: (async () => {
        if (!cache_id) return;

        if (!R_) return;

        const [E__, R__] = await NS_promise.F_catch_promise({
          promise: NS_db_rc.upsert({
            payload: {
              id: cache_id,
              ttl: NS_date_n_time.F_duration_to_milliseconds({
                count: 1,
                type: "minute"
              }),
              cache: { data: R_?.data || R_ }
            }
          })
        });

        if (E__ || !R__) {
          await redis()?.set(
            cache_id,
            { data: R_?.data || R_ },
            {
              ex: NS_date_n_time.F_duration_to_seconds({
                count: 1,
                type: "minute"
              })
            }
          );
        }
      })()
    });
  } catch (error) {
    console.error(
      "Fatal exception caught during continuous streaming processing loop:",
      error,
      "\n"
    );

    process.exit(1);
  } finally {
    process.exit(0);
  }
}

async function get_dbproxy() {
  // workerd
  const workerd = await NS_scrape_post_processing_helper.get_cloudflare_proxy(
    {}
  );

  if (!workerd?.available) {
    throw new Error("dbp workerd not available");
  }

  // workerv
  let workerv = await NS_scrape_post_processing_helper.get_alwaysdata_proxy({});

  if (!workerv?.available) {
    workerv = workerd;
  }

  // workereo
  let workereo = await NS_scrape_post_processing_helper.get_edgeone_proxy({});

  if (!workereo?.available) {
    workereo = workerd;
  }

  // serverful
  const workersf = await NS_scrape_post_processing_helper.get_serverful_proxy(
    {}
  );

  if (!workersf?.available && !workersf?.fallback) {
    throw new Error("dbp serverful not available");
  }

  const is_fallback = true;
  // !workersf.available && workersf.fallback ? true : false;

  return {
    workerd: new URL(workerd.available),
    workerv: new URL(workerv.available),
    workereo: new URL(workereo.available),
    workersf: {
      _: new URL(workersf.available || workersf.fallback),
      is_fallback
    }
  };
}

export const scrape_sub_router = new Elysia({
  prefix: "/scrape",
  normalize: "typebox"
}).post(
  "/playback/:portal",
  {
    body: NS_general_crawl.route_schema.v,
    params: t.Object({
      portal: t.String({
        error() {
          return "Invalid portal, Expected string";
        }
      })
    })
  },
  async (ctx) => {
    const { query, params, request, status, body } = ctx;

    const req_signal = request.signal;
    const { portal } = params;

    return await handle_process({
      payload: {
        portal,
        body,
        REQ0: (body as any).req0
      }
    });
  }
);

async function handle_process(arg0: { payload: Record<string, any> }) {
  const { payload } = arg0;

  const REQ0 = NS_routes_c.F_is_url(payload.REQ0)
    ? new URL(payload.REQ0)
    : undefined;

  const body = payload.body;
  const portal = payload.portal;

  const proxies = await get_dbproxy();

  const [E_, R_] = await NS_promise.F_catch_promise({
    promise: PptXGenericProcessHandler({
      payload: body,
      portal,
      REQ_ORIGIN: REQ0?.origin,
      self_host: {
        probe: FfmpegV2HandleProcessData,
        proxies: proxies
      }
    })
  });

  if (E_) {
    throw E_;
  }

  return R_;
}
