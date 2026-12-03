import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Current } from '../../membership/auth/current.decorator';
import { SessionAccount } from '../../../platform/session-account';
import { pageFrom } from '../../../platform/pagination';
import { ProjectsService } from './projects.service';

const CreateProjectBody = z.object({
  title: z.string().min(1).max(100),
  description: z.string().max(2000).default(''),
  mode: z.enum(['public', 'internal']),
});

const AddParticipantBody = z.object({ accountId: z.string().uuid() });

const TaskFields = z.object({
  title: z.string().min(1).max(200),
  assigneeId: z.string().uuid().nullish(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish(),
  dependsOn: z.string().uuid().nullish(),
});

const UpdateTaskBody = TaskFields.partial().extend({
  status: z.enum(['todo', 'doing', 'done']).optional(),
});

const RetrospectiveBody = z.object({ text: z.string().min(1).max(5000) });

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@Current() actor: SessionAccount, @Query() query: Record<string, unknown>) {
    return this.projects.list(actor, pageFrom(query, 50, 100));
  }

  @Post()
  create(@Current() actor: SessionAccount, @Body() body: unknown) {
    return this.projects.create(actor, CreateProjectBody.parse(body));
  }

  @Get(':id')
  detail(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.projects.detail(actor, id, pageFrom(query, 200, 500));
  }

  @Post(':id/participants')
  addParticipant(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.projects.addParticipant(actor, id, AddParticipantBody.parse(body).accountId);
  }

  @Post(':id/tasks')
  createTask(@Current() actor: SessionAccount, @Param('id') id: string, @Body() body: unknown) {
    return this.projects.createTask(actor, id, TaskFields.parse(body));
  }

  @Patch(':id/tasks/:taskId')
  updateTask(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: unknown,
  ) {
    return this.projects.updateTask(actor, id, taskId, UpdateTaskBody.parse(body));
  }

  @Post(':id/complete')
  complete(@Current() actor: SessionAccount, @Param('id') id: string) {
    return this.projects.complete(actor, id);
  }

  @Post(':id/retrospective')
  retrospective(
    @Current() actor: SessionAccount,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.projects.setRetrospective(actor, id, RetrospectiveBody.parse(body).text);
  }
}
