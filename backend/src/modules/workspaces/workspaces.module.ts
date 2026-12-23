import { Module } from '@nestjs/common';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';
import { MembersController, InvitationsController } from '../members/members.controller';
import { MembersService } from '../members/members.service';

@Module({
  controllers: [WorkspacesController, MembersController, InvitationsController],
  providers: [WorkspacesService, MembersService],
})
export class WorkspacesModule {}
