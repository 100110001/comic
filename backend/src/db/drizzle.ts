import type {
  DatabaseSync,
  SQLInputValue,
  StatementResultingChanges,
  StatementSync,
} from "node:sqlite";
import { fillPlaceholders, type TablesRelationalConfig } from "drizzle-orm";
import {
  BaseSQLiteDatabase,
  SQLitePreparedQuery,
  SQLiteSession,
  SQLiteSyncDialect,
  SQLiteTransaction,
  type PreparedQueryConfig,
  type SQLiteTransactionConfig,
} from "drizzle-orm/sqlite-core";
import { mapResultRow } from "drizzle-orm/utils";
import { transaction } from "./sqlite.ts";

// 使用现有同步方言和迁移记录。Drizzle 0.45 的行映射函数未随驱动类型一同导出。
type Session = SQLiteSession<
  "sync",
  StatementResultingChanges,
  Record<string, never>,
  TablesRelationalConfig
>;
type Prepare = Parameters<Session["prepareQuery"]>;
declare module "drizzle-orm/utils" {
  function mapResultRow(
    fields: NonNullable<Prepare[1]>,
    row: unknown[],
    joins?: Record<string, boolean>,
  ): unknown;
}

class NativeTransaction extends SQLiteTransaction<
  "sync",
  StatementResultingChanges,
  Record<string, never>,
  TablesRelationalConfig
> {}

class NativeSession extends SQLiteSession<
  "sync",
  StatementResultingChanges,
  Record<string, never>,
  TablesRelationalConfig
> {
  readonly client: DatabaseSync;
  readonly driver: SQLiteSyncDialect;
  constructor(client: DatabaseSync, driver: SQLiteSyncDialect) {
    super(driver);
    this.client = client;
    this.driver = driver;
  }

  transaction<T>(
    work: (tx: NativeTransaction) => T,
    config?: SQLiteTransactionConfig,
  ): T {
    return transaction(
      this.client,
      () => work(new NativeTransaction("sync", this.driver, this, undefined)),
      config?.behavior,
    );
  }

  prepareQuery(...args: Prepare) {
    return new NativeQuery(this.client, args);
  }
}

// 原始 SQL 按列名返回。Drizzle 按列顺序处理字段、别名及联表投影。
class NativeQuery extends SQLitePreparedQuery<
  PreparedQueryConfig & { type: "sync" }
> {
  declare joinsNotNullableMap?: Record<string, boolean>;
  private readonly statement: StatementSync;
  private readonly fields: Prepare[1];
  private readonly mapper: Prepare[4];

  constructor(
    client: DatabaseSync,
    [query, fields, method, , mapper]: Prepare,
  ) {
    super("sync", method, query);
    this.statement = client.prepare(query.sql);
    this.fields = fields;
    this.mapper = mapper;
  }

  private params(values: Record<string, unknown> = {}) {
    return fillPlaceholders(this.query.params, values) as SQLInputValue[];
  }

  run(values?: Record<string, unknown>) {
    return this.statement.run(...this.params(values));
  }

  values(values?: Record<string, unknown>) {
    this.statement.setReturnArrays(true);
    return this.statement.all(...this.params(values)) as unknown as unknown[][];
  }

  all(values?: Record<string, unknown>) {
    const { fields, mapper, statement } = this;
    if (mapper) return mapper(this.values(values));
    if (fields)
      return this.values(values).map((row) =>
        mapResultRow(fields, row, this.joinsNotNullableMap),
      );
    statement.setReturnArrays(false);
    return statement.all(...this.params(values));
  }

  get(values?: Record<string, unknown>) {
    const { fields, mapper, statement } = this;
    statement.setReturnArrays(!!fields || !!mapper);
    const row = statement.get(...this.params(values));
    if (!row) return undefined;
    const columns = row as unknown as unknown[];
    if (mapper) return mapper([columns]);
    return fields
      ? mapResultRow(fields, columns, this.joinsNotNullableMap)
      : row;
  }
}

export function connectDrizzle(sqlite: DatabaseSync) {
  const dialect = new SQLiteSyncDialect();
  const session: Session = new NativeSession(sqlite, dialect);
  const db = new BaseSQLiteDatabase("sync", dialect, session, undefined);
  return { db, dialect, session };
}
