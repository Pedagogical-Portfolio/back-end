import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GuardianLinksController } from './guardian-links.controller';
import { GuardianInvitesController } from './guardian-invites.controller';
import { GuardianLinksService } from './guardian-links.service';

@Module({
  imports: [AuthModule],
  controllers: [GuardianLinksController, GuardianInvitesController],
  providers: [GuardianLinksService],
})
export class GuardianLinksModule {}
