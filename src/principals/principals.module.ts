import { Module } from '@nestjs/common';
import { PrincipalsController } from './principals.controller';
import { PrincipalsService } from './principals.service';

@Module({
  controllers: [PrincipalsController],
  providers: [PrincipalsService],
})
export class PrincipalsModule {}
