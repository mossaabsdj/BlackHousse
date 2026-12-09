import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

/**
 * Creates the first admin account (standalone script).
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-password' [ADMIN_PHONE=05...] node lib/admin.js
 * No default credentials: the script refuses to run without them.
 */
async function main() {
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || "");
  const phone = String(process.env.ADMIN_PHONE || "").trim();

  if (!email.includes("@")) {
    throw new Error("Set ADMIN_EMAIL to the admin's email address.");
  }
  if (password.length < 12) {
    throw new Error("Set ADMIN_PASSWORD (at least 12 characters).");
  }

  // Check if admin already exists
  const existingAdmin = await prisma.compte.findUnique({
    where: { email },
  });

  if (existingAdmin) {
    console.log("Admin account already exists.");
    return;
  }

  // Hash password
  const hashedPassword = await bcrypt.hash(password, 10);

  // Create admin account
  const admin = await prisma.compte.create({
    data: {
      fullName: "admin",
      email,
      phone,
      country: "Algeria",
      role: "ADMIN",
      Password: hashedPassword,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      country: true,
      role: true,
    },
  });

  console.log("Admin account created successfully:");
  console.log(admin);
}

main()
  .catch((error) => {
    console.error("Error creating admin:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });