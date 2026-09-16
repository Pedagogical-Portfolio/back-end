import { Module } from '@nestjs/common';
import { PedagoguesController } from './pedagogues.controller';
import { PedagoguesService } from './pedagogues.service';

@Module({
  controllers: [PedagoguesController],
  providers: [PedagoguesService],
})
export class PedagoguesModule {}
