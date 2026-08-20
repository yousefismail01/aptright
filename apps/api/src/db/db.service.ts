import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, type QueryResultRow } from 'pg';

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly pool = new Pool({
    connectionString: process.env.DATABASE_URL ?? 'postgres://127.0.0.1:5432/aptscore',
    max: 10,
  });

  query<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.pool.query<T>(sql, params).then((r) => r.rows);
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
