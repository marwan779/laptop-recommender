using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Users.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddProsConsSuggestions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "pros_cons_suggestions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    submitter_email = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    canonical_id = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    laptop_title_snapshot = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    point_type = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    original_text = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: false),
                    ownership_note = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "PENDING"),
                    approved_text_en = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    approved_text_ar = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    admin_notes = table.Column<string>(type: "character varying(1000)", maxLength: 1000, nullable: true),
                    reviewed_by_user_id = table.Column<Guid>(type: "uuid", nullable: true),
                    reviewed_at_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    created_at_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    updated_at_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_pros_cons_suggestions", x => x.id);
                    table.ForeignKey(
                        name: "FK_pros_cons_suggestions_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_pros_cons_suggestions_canonical_id",
                table: "pros_cons_suggestions",
                column: "canonical_id");

            migrationBuilder.CreateIndex(
                name: "IX_pros_cons_suggestions_status_created_at_utc",
                table: "pros_cons_suggestions",
                columns: new[] { "status", "created_at_utc" });

            migrationBuilder.CreateIndex(
                name: "IX_pros_cons_suggestions_user_id_created_at_utc",
                table: "pros_cons_suggestions",
                columns: new[] { "user_id", "created_at_utc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "pros_cons_suggestions");
        }
    }
}
