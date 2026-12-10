import knex from "knex";
import { config } from "../config";
import { observeConnectionAcquisition } from "../utils/connection-observation";
import { logFailure } from "../utils/failure-log";

export const db = knex({
  client: "mysql2",
  connection: {
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: config.db.name,
    charset: "utf8mb4",
  },
  pool: { min: 0, max: 10 },
  // Knex 的默认警告可能拼接连接异常、SQL或stack；不读取原消息。
  log: {
    warn: () => logFailure("db.driver-warning", null),
    error: () => logFailure("db.driver-error", null),
    deprecate: () => logFailure("db.driver-deprecation", null),
    debug: () => {},
  },
});

observeConnectionAcquisition(db.client);
