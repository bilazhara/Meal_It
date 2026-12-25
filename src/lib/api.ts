import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

/**
 * Helper respons API yang seragam untuk seluruh route handler REST.
 * Format error: { error: string, code?: string, details?: unknown }
 * Format sukses memakai NextResponse.json(...) langsung dengan status yang sesuai.
 */

type ErrorExtra = {
  code?: string;
  details?: unknown;
};

export function jsonError(status: number, message: string, extra: ErrorExtra = {}) {
  return NextResponse.json(
    {
      error: message,
      ...(extra.code ? { code: extra.code } : {}),
      ...(extra.details !== undefined ? { details: extra.details } : {}),
    },
    { status }
  );
}

export function jsonValidationError(details: unknown) {
  return jsonError(400, "Data yang dikirim tidak valid.", {
    code: "VALIDATION_ERROR",
    details,
  });
}

export function jsonInvalidJson() {
  return jsonError(400, "Body request harus berupa JSON yang valid.", {
    code: "INVALID_JSON",
  });
}

export function jsonUnauthorized(message = "Kamu harus login terlebih dahulu.") {
  return jsonError(401, message, { code: "UNAUTHORIZED" });
}

export function jsonForbidden(message = "Kamu tidak memiliki akses untuk aksi ini.") {
  return jsonError(403, message, { code: "FORBIDDEN" });
}

export function jsonNotFound(message = "Data tidak ditemukan.") {
  return jsonError(404, message, { code: "NOT_FOUND" });
}

/**
 * Membaca body JSON dengan aman. Bila body bukan JSON valid,
 * mengembalikan respons 400 yang siap dikembalikan dari route handler.
 */
export async function parseJsonBody(
  req: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  try {
    const data: unknown = await req.json();
    return { ok: true, data };
  } catch {
    return { ok: false, response: jsonInvalidJson() };
  }
}

/**
 * Memetakan error Prisma ke status code HTTP yang konsisten:
 * - P2002 (unique constraint)  -> 409 Conflict
 * - P2025 (record not found)   -> 404 Not Found
 * - P2003 (foreign key)        -> 409 Conflict
 * - P2000 (value too long)     -> 400 Bad Request
 * - error lain                 -> 500 Internal Server Error
 */
export function handleRouteError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      const target = Array.isArray(error.meta?.target)
        ? (error.meta?.target as string[]).join(", ")
        : "";
      return jsonError(
        409,
        target
          ? `Data dengan ${target} sudah terdaftar.`
          : "Data yang sama sudah terdaftar.",
        { code: "DUPLICATE" }
      );
    }
    if (error.code === "P2025") {
      return jsonNotFound();
    }
    if (error.code === "P2003") {
      return jsonError(
        409,
        "Data tidak dapat dihapus karena masih direferensikan oleh data lain.",
        { code: "RELATION_CONFLICT" }
      );
    }
    if (error.code === "P2000") {
      return jsonValidationError([
        { field: "(root)", message: "Nilai input terlalu panjang untuk kolom database." },
      ]);
    }
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return jsonError(400, "Struktur data yang dikirim tidak valid.", {
      code: "VALIDATION_ERROR",
    });
  }

  console.error("[API] Unhandled error:", error);
  return jsonError(500, "Terjadi kesalahan pada server.", {
    code: "INTERNAL_SERVER_ERROR",
  });
}
