import { z } from 'zod';

/** Коды ошибок услуг и выдачи (change add-manual-provisioning). Текст для человека — в @ayon/dictionary (serviceErrorText). */
export const ServiceErrorCode = z.enum(['service_not_found', 'provisioning_task_done']);
export type ServiceErrorCode = z.infer<typeof ServiceErrorCode>;
