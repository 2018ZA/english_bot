import { Controller, HttpCode, Post } from '@nestjs/common';
import { clientEventsRequestSchema } from '@english-bot/api-contract';
import type { z } from 'zod';
import { type AuthUser, CurrentUser } from '../../common/auth';
import { ZBody } from '../../common/zod';
import { EventsService } from './events.service';

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  /** POST /events (AN-01): только screen_view и session_heartbeat, до 50 в пакете. */
  @Post()
  @HttpCode(202)
  ingest(
    @CurrentUser() user: AuthUser,
    @ZBody(clientEventsRequestSchema) body: z.infer<typeof clientEventsRequestSchema>,
  ) {
    return this.events.ingest(user.id, body.events);
  }
}
