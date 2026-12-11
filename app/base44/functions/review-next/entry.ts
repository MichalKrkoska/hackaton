import { nextReview } from "../../shared/creative/review.js";
import { adminContext, failure, reply } from "../../shared/creative/runtime.ts";

export default async function reviewNext(request: Request): Promise<Response> {
  if (!["GET", "POST"].includes(request.method)) return reply({ error: "Use GET or POST." }, 405);
  try {
    return reply(await nextReview(await adminContext(request)));
  } catch (error) {
    return failure(error);
  }
}
