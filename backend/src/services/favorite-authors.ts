import { eq, and, isNull, desc, count } from "drizzle-orm";
import { getStorage } from "../db/storage.ts";
import { favoriteAuthors as fa, comics } from "../db/schema.ts";
import { invalidateApiCache } from "../db/cache.ts";
export async function getFavoriteAuthors() {
  return getStorage()
    .db.select({
      author: fa.author,
      comic_count: count(comics.id),
      created_at: fa.created_at,
    })
    .from(fa)
    .leftJoin(
      comics,
      and(eq(comics.author, fa.author), isNull(comics.deleted_at)),
    )
    .groupBy(fa.id)
    .orderBy(desc(fa.created_at), desc(fa.id))
    .all();
}
export async function favoriteAuthor(author: string) {
  getStorage().db.insert(fa).values({ author }).onConflictDoNothing().run();
  await invalidateApiCache(["authors", "author-details"]);
  return { author, favorited: true };
}
export async function unfavoriteAuthor(author: string) {
  getStorage().db.delete(fa).where(eq(fa.author, author)).run();
  await invalidateApiCache(["authors", "author-details"]);
  return { author, favorited: false };
}
