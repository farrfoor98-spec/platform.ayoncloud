import { eq, desc } from 'drizzle-orm';
import { type Db, type Tx, serviceCredentials, auditLog } from '@ayon/db';
import type { FieldCrypto } from '@ayon/lib-field-crypto';

/**
 * Единственный путь к паролям серверов. Прямой доступ к service_credentials
 * из приложений запрещён (scripts/check-boundaries.mjs, правило encrypted-entity).
 */
export class CredentialsRepository {
  constructor(private readonly db: Db, private readonly crypto: FieldCrypto) {}

  async save(tx: Tx, v: { serviceId: string; username: string; sshPort: number; password?: string; issuedBy: string | null }) {
    await tx.insert(serviceCredentials).values({
      serviceId: v.serviceId, username: v.username, sshPort: v.sshPort,
      passwordEncrypted: v.password ? this.crypto.encrypt(v.password) : null, issuedBy: v.issuedBy,
    });
  }

  /** Показ пароля клиенту: расшифровка + отметка времени + запись в аудит. */
  async reveal(serviceId: string, actorId: string) {
    return this.db.transaction(async (tx) => {
      const [c] = await tx.select().from(serviceCredentials).where(eq(serviceCredentials.serviceId, serviceId)).orderBy(desc(serviceCredentials.createdAt)).limit(1);
      if (!c) return null;
      await tx.update(serviceCredentials).set({ revealedAt: new Date() }).where(eq(serviceCredentials.id, c.id));
      await tx.insert(auditLog).values({ actorId, action: 'service.credentials.revealed', entity: 'service', entityId: serviceId });
      return { username: c.username, sshPort: c.sshPort, password: c.passwordEncrypted ? this.crypto.decrypt(c.passwordEncrypted) : null };
    });
  }
}
