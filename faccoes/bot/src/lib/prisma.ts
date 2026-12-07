import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { __faccoesPrisma?: PrismaClient };

export const prisma: PrismaClient = globalForPrisma.__faccoesPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__faccoesPrisma = prisma;
}
