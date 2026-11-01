import { Test, TestingModule } from '@nestjs/testing';
import { PermissionsService } from './permissions.service';
import { DatabaseService } from '../database/database.service';
// Hàm test cơ bản xem service có được định nghĩa hay không
// Sinh ra theo lệnh nest g service permissions --no-spec
describe('PermissionsService', () => {
  let service: PermissionsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PermissionsService,
        { provide: DatabaseService, useValue: { query: async () => ({ rows: [] }), transaction: async () => undefined } },
      ],
    }).compile();

    service = module.get<PermissionsService>(PermissionsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
