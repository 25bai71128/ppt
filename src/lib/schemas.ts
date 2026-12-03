import { z } from "zod";

export const loginSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(1).max(200),
    captchaToken: z.string().max(4096).optional(),
    next: z.string().max(500).optional(),
  })
  .strict();

export const registerSchema = z
  .object({
    email: z.string().trim().email().max(254),
    password: z.string().min(10, "Password must be at least 10 characters").max(200),
    captchaToken: z.string().max(4096).optional(),
    next: z.string().max(2048).optional(),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: z.string().trim().email().max(254),
    captchaToken: z.string().max(4096).optional(),
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    password: z.string().min(10, "Password must be at least 10 characters").max(200),
  })
  .strict();

export const teamMemberInputSchema = z
  .object({
    full_name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    is_leader: z.boolean(),
    declares_girl: z.boolean(),
    affiliation: z.string().trim().max(100).optional().default(""),
  })
  .strict();

export const createTeamSchema = z
  .object({
    team_name: z.string().trim().min(2).max(60),
    members: z.array(teamMemberInputSchema).min(2).max(4),
    consent_confirmed: z.literal(true, {
      error: "You must confirm member consent and eligibility accuracy",
    }),
  })
  .strict();

export const updateTeamMembersSchema = z
  .object({
    team_id: z.string().uuid(),
    members: z.array(teamMemberInputSchema).min(2).max(4),
    consent_confirmed: z.literal(true, {
      error: "You must confirm member consent and eligibility accuracy",
    }),
  })
  .strict();

export const selectProblemStatementSchema = z
  .object({
    ps_id: z.string().uuid(),
  })
  .strict();

export const uploadIntentSchema = z
  .object({
    size_bytes: z.number().int().positive().max(26214400),
    ext: z.enum(["pdf", "pptx"]),
  })
  .strict();

export const uploadConfirmSchema = z
  .object({
    intent_id: z.string().uuid(),
    filename: z.string().trim().min(1).max(255),
  })
  .strict();

export const reviewSubmissionSchema = z
  .object({
    submission_id: z.string().uuid(),
    decision: z.enum(["under_review", "selected", "rejected"]),
    internal_note: z.string().max(2000).optional().default(""),
    expected_version: z.number().int().positive(),
  })
  .strict();

export const grantOverrideSchema = z
  .object({
    team_id: z.string().uuid(),
    hours: z.number().int().min(1).max(24),
    reason: z.string().trim().min(10).max(500),
  })
  .strict();

export const changePsSchema = z
  .object({
    team_id: z.string().uuid(),
    ps_id: z.string().uuid(),
    reason: z.string().trim().min(10).max(500),
  })
  .strict();

export const correctEligibilitySchema = z
  .object({
    member_id: z.string().uuid(),
    declares_girl: z.boolean(),
    reason: z.string().trim().min(10).max(500),
  })
  .strict();

export const domainUpsertSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(100),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{2,60}$/, "Slug must be 2-60 lowercase alphanumeric/hyphen characters"),
    description: z.string().trim().max(1000).optional().default(""),
    display_order: z.number().int().min(0).max(9999),
    status: z.enum(["draft", "published", "archived"]),
  })
  .strict();

export const problemStatementUpsertSchema = z
  .object({
    id: z.string().uuid().optional(),
    domain_id: z.string().uuid(),
    ps_number: z.number().int().positive(),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{2,80}$/, "Slug must be 2-80 lowercase alphanumeric/hyphen characters"),
    title: z.string().trim().min(3).max(200),
    short_description: z.string().trim().max(500).optional().default(""),
    body_markdown: z.string().max(25000).optional().default(""),
    status: z.enum(["draft", "published", "archived"]),
  })
  .strict();

export const setSettingSchema = z
  .object({
    key: z.enum([
      "event_name",
      "event_timezone",
      "event_tagline",
      "registration_opens_at",
      "registration_closes_at",
      "submission_closes_at",
      "max_file_bytes",
      "results_visible",
    ]),
    value: z.union([z.string(), z.number(), z.boolean()]),
  })
  .strict();

export const grantAdminSchema = z
  .object({
    target_user_id: z.string().uuid(),
    role: z.enum(["admin", "super_admin"]),
  })
  .strict();

export const revokeAdminSchema = z
  .object({
    target_user_id: z.string().uuid(),
  })
  .strict();

export const eraseTeamSchema = z
  .object({
    team_id: z.string().uuid(),
    reason: z.string().trim().min(10).max(500),
  })
  .strict();
