import { Body, Controller, HttpCode, Logger, Post, UseGuards } from '@nestjs/common';
import { ReportRequest, type ReportResponse } from '@aptscore/contracts';
import { ReportService } from './report.service.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';

@UseGuards(RateLimitGuard)
@Controller('api')
export class ReportController {
  private readonly log = new Logger(ReportController.name);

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
      // Log the real error; return a generic one. The raw message can carry
      // SQL text, table names, and connection details, and this endpoint is
      // public.
      this.log.error(
        `report failed for bbl=${parsed.data.suggestion.bbl}: ${(e as Error).message}`,
        (e as Error).stack,
      );
      return {
        ok: false,
        error: {
          code: 'INTERNAL',
          message: 'We could not generate this report. Please try again.',
        },
      };
    }
  }
}
