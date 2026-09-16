import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentSchoolId } from '../auth/decorators/current-school-id.decorator';
import { Audit } from '../common/decorators/audit.decorator';
import {
  EducationNetworksService,
  MAX_LOGO_SIZE_BYTES,
} from './education-networks.service';
import { UpdateEducationNetworkDto } from './dto/update-education-network.dto';

// Identidade institucional da rede/secretaria. Leitura liberada também ao
// Professor porque é ele quem gera o relatório oficial do aluno — o
// cabeçalho do documento vem daqui. Escrita fica com Coordenador e Diretor
// (configuração administrativa, não pedagógica).
@ApiTags('Education Network')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordinator', 'principal')
@Controller('education-network')
export class EducationNetworksController {
  constructor(
    private readonly educationNetworksService: EducationNetworksService,
  ) {}

  @ApiOperation({ summary: 'Identidade institucional da rede da escola' })
  @Roles('teacher', 'coordinator', 'principal')
  @Get()
  find(@CurrentSchoolId() schoolId: string) {
    return this.educationNetworksService.findForSchool(schoolId);
  }

  @ApiOperation({ summary: 'Logo institucional da rede (imagem)' })
  @Roles('teacher', 'coordinator', 'principal')
  @Get('logo')
  async getLogo(@CurrentSchoolId() schoolId: string) {
    const buffer = await this.educationNetworksService.readLogo(schoolId);
    // `inline`, não `attachment`: o logo é exibido dentro do documento
    // (a moldura do relatório o carrega com <img>), não baixado à parte.
    return new StreamableFile(buffer, { disposition: 'inline' });
  }

  @ApiOperation({ summary: 'Atualiza a identidade institucional da rede' })
  @Audit('EducationNetwork.update', 'EducationNetwork')
  @Patch()
  update(
    @CurrentSchoolId() schoolId: string,
    @Body() dto: UpdateEducationNetworkDto,
  ) {
    return this.educationNetworksService.update(schoolId, dto);
  }

  @ApiOperation({ summary: 'Envia o logo institucional da rede' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @Audit('EducationNetwork.uploadLogo', 'EducationNetwork')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_LOGO_SIZE_BYTES } }),
  )
  @Post('logo')
  async uploadLogo(
    @CurrentSchoolId() schoolId: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Envie um arquivo de imagem.');
    }
    return this.educationNetworksService.uploadLogo(schoolId, {
      buffer: file.buffer,
      originalName: file.originalname,
      mimeType: file.mimetype,
    });
  }
}
