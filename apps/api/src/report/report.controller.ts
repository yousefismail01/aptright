import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ReportRequest, type ReportResponse } from '@aptscore/contracts';
import { ReportService } from './report.service.js';

@Controller('api')
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  @Post('report')
  @HttpCode(200)
  async report(@Body() body: unknown): Promise<ReportResponse> {
    // Free-text addresses are rejected here, not just discouraged in the UI:
    // the payload must be a suggestion the user picked, carrying a real BBL.
    const parsed = ReportRequest.safeParse(body);
    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: 'INVALID_SUGGESTION',
          message: 'Please choose an address from the suggestions list.',
        },
      };
    }
    try {
      return { ok: true, report: await this.reports.build(parsed.data) };
    } catch (e) {
      return {
        ok: false,
        error: { code: 'INTERNAL', message: (e as Error).message },
      };
    }
  }
}
