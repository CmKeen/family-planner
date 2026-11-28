CREATE TYPE "public"."comment_kind" AS ENUM('comment', 'suggestion');--> statement-breakpoint
CREATE TYPE "public"."dish_source" AS ENUM('manual', 'ai', 'import');--> statement-breakpoint
CREATE TYPE "public"."dish_status" AS ENUM('classic', 'discovery', 'archived');--> statement-breakpoint
CREATE TYPE "public"."kosher_category" AS ENUM('meat', 'dairy', 'parve');--> statement-breakpoint
CREATE TYPE "public"."opinion" AS ENUM('love', 'like', 'dislike');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('boss', 'member');--> statement-breakpoint
CREATE TYPE "public"."slot" AS ENUM('lunch', 'dinner');--> statement-breakpoint
CREATE TYPE "public"."slot_kind" AS ENUM('normal', 'quick', 'shabbat', 'keeps_warm', 'simple');--> statement-breakpoint
CREATE TYPE "public"."vote_value" AS ENUM('up', 'down');--> statement-breakpoint
CREATE TYPE "public"."week_status" AS ENUM('preview', 'open', 'locked');--> statement-breakpoint
CREATE TABLE "absences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"date" date NOT NULL,
	"slot" "slot",
	"note" text,
	CONSTRAINT "absences_member_date_slot_uq" UNIQUE NULLS NOT DISTINCT("member_id","date","slot")
);
--> statement-breakpoint
CREATE TABLE "busy_evenings" (
	"date" date PRIMARY KEY NOT NULL,
	"note" text,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"meal_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"kind" "comment_kind" NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discovery_feedback" (
	"dish_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"keep" boolean NOT NULL,
	CONSTRAINT "discovery_feedback_dish_id_member_id_pk" PRIMARY KEY("dish_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "dish_opinions" (
	"member_id" uuid NOT NULL,
	"dish_id" uuid NOT NULL,
	"value" "opinion" NOT NULL,
	CONSTRAINT "dish_opinions_member_id_dish_id_pk" PRIMARY KEY("member_id","dish_id")
);
--> statement-breakpoint
CREATE TABLE "dishes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"photo_url" text,
	"recipe_url" text,
	"prep_minutes" integer NOT NULL,
	"kosher_category" "kosher_category" NOT NULL,
	"ingredients" text[] DEFAULT '{}'::text[] NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "dish_status" NOT NULL,
	"source" "dish_source" NOT NULL,
	"adaptation_note" text,
	"created_by" uuid,
	"first_eaten_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"week_id" uuid NOT NULL,
	"date" date NOT NULL,
	"slot" "slot" NOT NULL,
	"kind" "slot_kind" NOT NULL,
	"dish_id" uuid,
	"empty_reason" text,
	"alternative_dish_id" uuid,
	"alternative_reason" text,
	"changed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"role" "role" NOT NULL,
	"token_hash" text NOT NULL,
	"color" text NOT NULL,
	"notify_prefs" jsonb DEFAULT '{"menuReady":true,"reminder":true,"tonight":true,"discovery":true,"boss":true}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "notification_log" (
	"key" text PRIMARY KEY NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "settings_singleton" CHECK ("settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "votes" (
	"meal_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"value" "vote_value" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "votes_meal_id_member_id_pk" PRIMARY KEY("meal_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "weeks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"start_date" date NOT NULL,
	"status" "week_status" NOT NULL,
	"deadline_at" timestamp with time zone NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weeks_start_date_unique" UNIQUE("start_date")
);
--> statement-breakpoint
ALTER TABLE "absences" ADD CONSTRAINT "absences_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "busy_evenings" ADD CONSTRAINT "busy_evenings_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_meal_id_meals_id_fk" FOREIGN KEY ("meal_id") REFERENCES "public"."meals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_feedback" ADD CONSTRAINT "discovery_feedback_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_feedback" ADD CONSTRAINT "discovery_feedback_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_opinions" ADD CONSTRAINT "dish_opinions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_opinions" ADD CONSTRAINT "dish_opinions_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_created_by_members_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_week_id_weeks_id_fk" FOREIGN KEY ("week_id") REFERENCES "public"."weeks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meals" ADD CONSTRAINT "meals_alternative_dish_id_dishes_id_fk" FOREIGN KEY ("alternative_dish_id") REFERENCES "public"."dishes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_meal_id_meals_id_fk" FOREIGN KEY ("meal_id") REFERENCES "public"."meals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votes" ADD CONSTRAINT "votes_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weeks" ADD CONSTRAINT "weeks_locked_by_members_id_fk" FOREIGN KEY ("locked_by") REFERENCES "public"."members"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dishes_name_lower_idx" ON "dishes" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "meals_week_date_slot_idx" ON "meals" USING btree ("week_id","date","slot");