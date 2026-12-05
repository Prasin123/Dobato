import { db } from '../db/index.ts';
import { transportCompanies, userProfiles, users } from '../db/schema.ts';
import { eq } from 'drizzle-orm';

const INITIAL_ADMIN_EMAIL = 'thprasin32@gmail.com';

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const normalizedEmail = email.toLowerCase();
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

    if (existing.length > 0) {
      const current = existing[0];
      // Ensure initial admin email retains admin access if not already set
      if (normalizedEmail === INITIAL_ADMIN_EMAIL && current.role !== 'admin') {
        const updated = await db
          .update(users)
          .set({ role: 'admin', isVerified: true, updatedAt: new Date() })
          .where(eq(users.id, current.id))
          .returning();
        return updated[0];
      }
      return current;
    }

    const initialRole = normalizedEmail === INITIAL_ADMIN_EMAIL ? 'admin' : 'customer';
    const result = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        fullName: displayName || normalizedEmail.split('@')[0],
        role: initialRole,
        isVerified: normalizedEmail === INITIAL_ADMIN_EMAIL,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail, updatedAt: new Date() },
      })
      .returning();

    const created = result[0];
    await db
      .insert(userProfiles)
      .values({
        userId: created.id,
        profileType: 'personal',
        city: 'Kathmandu',
        district: 'Kathmandu',
      })
      .onConflictDoNothing();

    return created;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to verify user account right now.', { cause: error });
  }
}

export async function getUserBundle(userId: number) {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) return null;

    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    const [company] = await db
      .select()
      .from(transportCompanies)
      .where(eq(transportCompanies.userId, userId))
      .limit(1);

    return { user, profile: profile || null, company: company || null };
  } catch (error) {
    console.error('Database getUserBundle failed:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}
