import { db } from "../db/knex";
import { invalidateApiCache } from "../db/redis";

export async function getFavoriteAuthors() {
  const rows = await db("favorite_authors as fa")
    .leftJoin("comics as c", function () {
      this.on(db.raw("BINARY c.author = BINARY fa.author")).onNull(
        "c.deleted_at",
      );
    })
    .select(
      "fa.author",
      db.raw("COUNT(DISTINCT c.id) as comic_count"),
      "fa.created_at",
    )
    .groupBy("fa.author", "fa.created_at")
    .orderBy("fa.created_at", "desc");
  return rows;
}

export async function favoriteAuthor(author: string) {
  await db("favorite_authors").insert({ author }).onConflict("author").ignore();
  await invalidateApiCache(["authors", "author-details"]);
  return { author, favorited: true };
}

export async function unfavoriteAuthor(author: string) {
  await db("favorite_authors")
    .whereRaw("BINARY author = BINARY ?", [author])
    .del();
  await invalidateApiCache(["authors", "author-details"]);
  return { author, favorited: false };
}
