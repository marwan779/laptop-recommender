using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Users.Domain.Entities;

namespace Users.Infrastructure.Persistence.Configurations;

public sealed class ProsConsSuggestionConfiguration : IEntityTypeConfiguration<ProsConsSuggestion>
{
    public void Configure(EntityTypeBuilder<ProsConsSuggestion> builder)
    {
        builder.ToTable("pros_cons_suggestions");

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Id)
            .HasColumnName("id")
            .ValueGeneratedNever();

        builder.Property(x => x.UserId)
            .HasColumnName("user_id")
            .IsRequired();

        builder.Property(x => x.SubmitterEmail)
            .HasColumnName("submitter_email")
            .HasMaxLength(256)
            .IsRequired();

        builder.Property(x => x.CanonicalId)
            .HasColumnName("canonical_id")
            .HasMaxLength(160)
            .IsRequired();

        builder.Property(x => x.LaptopTitleSnapshot)
            .HasColumnName("laptop_title_snapshot")
            .HasMaxLength(300);

        builder.Property(x => x.PointType)
            .HasColumnName("point_type")
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(x => x.OriginalText)
            .HasColumnName("original_text")
            .HasMaxLength(500)
            .IsRequired();

        builder.Property(x => x.OwnershipNote)
            .HasColumnName("ownership_note")
            .HasMaxLength(1000);

        builder.Property(x => x.Status)
            .HasColumnName("status")
            .HasMaxLength(20)
            .HasDefaultValue(ProsConsSuggestionStatuses.Pending)
            .IsRequired();

        builder.Property(x => x.ApprovedTextEn)
            .HasColumnName("approved_text_en")
            .HasMaxLength(300);

        builder.Property(x => x.ApprovedTextAr)
            .HasColumnName("approved_text_ar")
            .HasMaxLength(300);

        builder.Property(x => x.AdminNotes)
            .HasColumnName("admin_notes")
            .HasMaxLength(1000);

        builder.Property(x => x.ReviewedByUserId)
            .HasColumnName("reviewed_by_user_id");

        builder.Property(x => x.ReviewedAtUtc)
            .HasColumnName("reviewed_at_utc");

        builder.Property(x => x.CreatedAtUtc)
            .HasColumnName("created_at_utc")
            .IsRequired();

        builder.Property(x => x.UpdatedAtUtc)
            .HasColumnName("updated_at_utc");

        builder.HasIndex(x => new { x.Status, x.CreatedAtUtc });
        builder.HasIndex(x => new { x.UserId, x.CreatedAtUtc });
        builder.HasIndex(x => x.CanonicalId);

        builder.HasOne(x => x.User)
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
