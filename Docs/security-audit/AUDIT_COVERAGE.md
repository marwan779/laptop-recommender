# Audit Coverage Inventory

Status legend: `Not Started` | `In Progress` | `Inspected` | `Findings Identified` | `Blocked` | `Excluded With Justification`

## Global Summary
| Scope | Relevant Files | Inspected / Findings | Not Started | Excluded |
| :--- | :---: | :---: | :---: | :---: |
| `users-service` | 173 | 55 | 85 | 33 |
| `catalog-service` | 197 | 33 | 113 | 51 |
| `scraper-service` | 253 | 35 | 142 | 76 |
| `ai-recommender-service` | 84 | 17 | 53 | 14 |
| `edge-infra-ci` | 8 | 8 | 0 | 0 |
| **Total** | **715** | **148** | **393** | **174** |

## users-service (173 files)

| File | Status | Notes |
| :--- | :--- | :--- |
| `services/users-service/.env.example` | Inspected | Reviewed cleanly |
| `services/users-service/Dockerfile` | Findings Identified | SEC-009 |
| `services/users-service/src/Users.Api/appsettings.Development.json` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Api/appsettings.json` | Findings Identified | SEC-005 |
| `services/users-service/src/Users.Api/Areas/Users/Controllers/AdminController.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Api/Areas/Users/Controllers/AuthController.cs` | Findings Identified | SEC-002, SEC-003, SEC-004, SEC-006 |
| `services/users-service/src/Users.Api/Areas/Users/Controllers/FeedbackController.cs` | Findings Identified | SEC-003 |
| `services/users-service/src/Users.Api/Areas/Users/Controllers/NotificationsController.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Api/Areas/Users/Controllers/ProsConsSuggestionsController.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Api/Areas/Users/Controllers/UsersBaseController.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Api/Areas/Users/Controllers/WishlistController.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Api/Controllers/HealthController.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Api/Middleware/CorrelationIdMiddleware.cs` | Findings Identified | SEC-003 |
| `services/users-service/src/Users.Api/Middleware/ResponseCacheMiddleware.cs` | Findings Identified | SEC-006 |
| `services/users-service/src/Users.Api/Program.cs` | Findings Identified | SEC-001 |
| `services/users-service/src/Users.Api/Properties/launchSettings.json` | Not Started |  |
| `services/users-service/src/Users.Api/Users.Api.csproj` | Findings Identified | SEC-008 |
| `services/users-service/src/Users.Application/Common/Interfaces/Caching/ICacheProvider.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Email/IEmailSender.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/IDateTimeProvider.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/IHealthCheckService.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/IUnitOfWork.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Jobs/IBackgroundJobScheduler.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Logging/ILogContextAccessor.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Messaging/ICommunityProConEventPublisher.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Messaging/IIntegrationEventHandler.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/IFeedbackRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/IInboxRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/INotificationRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/IProsConsSuggestionRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/IRefreshTokenRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/IRoleRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/IUserRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Repositories/IWishlistRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Security/IJwtTokenGenerator.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Security/IPasswordHasher.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Interfaces/Slack/ISlackNotifier.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Common/Models/Result.cs` | Not Started |  |
| `services/users-service/src/Users.Application/DependencyInjection.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Admin/DTOs/AdminDtos.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Admin/Services/AdminUsersService.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Features/Admin/Services/IAdminUsersService.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Auth/DTOs/AuthResponse.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Auth/DTOs/LoginRequest.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Auth/DTOs/RefreshTokenRequest.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Auth/DTOs/RegisterRequest.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Auth/DTOs/UserProfileResponse.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Auth/Services/AuthService.cs` | Findings Identified | SEC-002 |
| `services/users-service/src/Users.Application/Features/Auth/Services/IAuthService.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Feedback/DTOs/FeedbackDtos.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Feedback/Services/FeedbackService.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Features/Feedback/Services/IFeedbackService.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Notifications/DTOs/NotificationDtos.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Notifications/Email/EmailBodyBuilder.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Features/Notifications/Events/LaptopPriceChangedEvent.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Notifications/Handlers/LaptopPriceChangedHandler.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Features/Notifications/Services/AffectedUserTracker.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Notifications/Services/INotificationService.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Notifications/Services/NotificationService.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Features/Notifications/Slack/SlackMessageBuilder.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Features/ProsCons/DTOs/ProsConsDtos.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/ProsCons/Services/IProsConsSuggestionService.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/ProsCons/Services/ProsConsSuggestionService.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Features/Wishlist/DTOs/AddWishlistItemRequest.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Wishlist/DTOs/UpdateWishlistPreferencesRequest.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Wishlist/DTOs/WishlistItemResponse.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Wishlist/Services/IWishlistService.cs` | Not Started |  |
| `services/users-service/src/Users.Application/Features/Wishlist/Services/WishlistService.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Application/Users.Application.csproj` | Not Started |  |
| `services/users-service/src/Users.Domain/Common/BaseEntity.cs` | Not Started |  |
| `services/users-service/src/Users.Domain/Common/DomainException.cs` | Not Started |  |
| `services/users-service/src/Users.Domain/Entities/FeedbackReport.cs` | Findings Identified | SEC-007 |
| `services/users-service/src/Users.Domain/Entities/InboxMessage.cs` | Not Started |  |
| `services/users-service/src/Users.Domain/Entities/Notification.cs` | Not Started |  |
| `services/users-service/src/Users.Domain/Entities/ProsConsSuggestion.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Domain/Entities/RefreshToken.cs` | Not Started |  |
| `services/users-service/src/Users.Domain/Entities/Role.cs` | Not Started |  |
| `services/users-service/src/Users.Domain/Entities/User.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Domain/Entities/WishlistItem.cs` | Findings Identified | SEC-007 |
| `services/users-service/src/Users.Domain/Users.Domain.csproj` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Caching/CacheOptions.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Caching/InMemoryCacheProvider.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Caching/RedisCacheProvider.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/DependencyInjection.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Email/EmailOptions.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Email/SmtpEmailSender.cs` | Findings Identified | SEC-006 |
| `services/users-service/src/Users.Infrastructure/Jobs/HangfireJobScheduler.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Jobs/PublishCommunityProConApprovedJob.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Jobs/SendFeedbackEmailJob.cs` | Findings Identified | SEC-006 |
| `services/users-service/src/Users.Infrastructure/Jobs/SendFeedbackSlackAlertJob.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Jobs/SendPriceAlertEmailJob.cs` | Findings Identified | SEC-006 |
| `services/users-service/src/Users.Infrastructure/Jobs/SendPriceAlertSlackJob.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Jobs/SendProsConsEmailJob.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Jobs/SendProsConsSlackAlertJob.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Logging/AsyncLocalLogContextAccessor.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Logging/ConsoleTextLogFormatter.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Logging/DatadogJsonLogFormatter.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Logging/GlobalLogger.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Logging/GlobalLoggerExtensions.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Logging/GlobalLoggerProvider.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Logging/LoggerConfig.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Messaging/LaptopPriceChangedConsumerProcessor.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Messaging/RabbitMqCommunityProConPublisher.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Messaging/RabbitMqConsumerBackgroundService.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Messaging/RabbitMqOptions.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/FeedbackReportConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/InboxMessageConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/NotificationConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/ProsConsSuggestionConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/RefreshTokenConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/RoleConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/UserConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Configurations/WishlistItemConfiguration.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/DatabaseHealthCheckService.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126183159_InitialAuthSchema.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126183159_InitialAuthSchema.Designer.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126195224_AddWishlistItems.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126195224_AddWishlistItems.Designer.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126202407_AddInboxMessages.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126202407_AddInboxMessages.Designer.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126205421_AddNotifications.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261126205421_AddNotifications.Designer.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261127080902_AddFeedbackReports.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261127080902_AddFeedbackReports.Designer.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261202073303_AddProsConsSuggestions.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/20261202073303_AddProsConsSuggestions.Designer.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Migrations/UsersDbContextModelSnapshot.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/FeedbackRepository.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/InboxRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/NotificationRepository.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/ProsConsSuggestionRepository.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/RefreshTokenRepository.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/RoleRepository.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/UserRepository.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/Repositories/WishlistRepository.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/Seeding/AdminSeederHostedService.cs` | Findings Identified | SEC-005 |
| `services/users-service/src/Users.Infrastructure/Persistence/Seeding/AdminSeedOptions.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Persistence/UsersDbContext.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Security/JwtSettings.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Security/JwtTokenGenerator.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Security/PasswordHasher.cs` | Findings Identified | SEC-002 |
| `services/users-service/src/Users.Infrastructure/Slack/SlackOptions.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Slack/SlackWebhookNotifier.cs` | Inspected | Reviewed cleanly |
| `services/users-service/src/Users.Infrastructure/Time/SystemDateTimeProvider.cs` | Not Started |  |
| `services/users-service/src/Users.Infrastructure/Users.Infrastructure.csproj` | Findings Identified | SEC-008 |
| `services/users-service/tests/Users.Application.UnitTests/Features/Admin/AdminUsersServiceTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Features/Auth/AuthServiceTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Features/Feedback/FeedbackServiceTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Features/Notifications/EmailBodyBuilderTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Features/Notifications/LaptopPriceChangedHandlerTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Features/Notifications/NotificationServiceTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Features/ProsCons/ProsConsSuggestionServiceTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Features/Wishlist/WishlistServiceTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Notifications/SlackMessageBuilderTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Application.UnitTests/Users.Application.UnitTests.csproj` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Domain.UnitTests/AuthDomainEntityTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Domain.UnitTests/BaseEntityTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Domain.UnitTests/Entities/ProsConsSuggestionTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Domain.UnitTests/InboxMessageTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Domain.UnitTests/NotificationTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Domain.UnitTests/Users.Domain.UnitTests.csproj` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Domain.UnitTests/WishlistItemTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Caching/CacheProviderTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Caching/ResponseCacheMiddlewareTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Jobs/SendPriceAlertEmailJobTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Logging/AsyncLocalLogContextAccessorTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Logging/CorrelationIdMiddlewareTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Logging/DatadogJsonLogFormatterTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Logging/LoggerConfigTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Messaging/LaptopPriceChangedConsumerProcessorTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Slack/SlackWebhookNotifierTests.cs` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/tests/Users.Infrastructure.UnitTests/Users.Infrastructure.UnitTests.csproj` | Excluded With Justification (Test / EF Designer) |  |
| `services/users-service/UsersService.slnx` | Inspected | Reviewed cleanly |

## catalog-service (197 files)

| File | Status | Notes |
| :--- | :--- | :--- |
| `services/catalog-service/.env.example` | Inspected | Reviewed cleanly |
| `services/catalog-service/alembic/env.py` | Not Started |  |
| `services/catalog-service/alembic/versions/2780cc9a0302_create_scraping_pointers_and_logs.py` | Not Started |  |
| `services/catalog-service/alembic/versions/39ea42df084b_restructure_laptop_specs_and_offers.py` | Not Started |  |
| `services/catalog-service/alembic/versions/4b8e1f6a2c93_create_offer_price_history.py` | Not Started |  |
| `services/catalog-service/alembic/versions/655f810025f8_add_offers_category_scores_and_.py` | Not Started |  |
| `services/catalog-service/alembic/versions/9f1c2a7d4b6e_add_catalog_cursor_index.py` | Not Started |  |
| `services/catalog-service/alembic/versions/a4c8e1f2d9b0_create_laptop_community_pros_cons.py` | Not Started |  |
| `services/catalog-service/alembic/versions/a4f1c7d29b63_add_reviews_lifecycle_columns.py` | Not Started |  |
| `services/catalog-service/alembic/versions/a8d3f9c1b204_add_laptop_chassis_key.py` | Not Started |  |
| `services/catalog-service/alembic/versions/b2138ccd2e9e_add_cpu_base_power_w.py` | Not Started |  |
| `services/catalog-service/alembic/versions/b7d4e2f6a9c1_add_review_intelligence_columns.py` | Not Started |  |
| `services/catalog-service/alembic/versions/be26c8adf878_create_initial_catalog_tables.py` | Not Started |  |
| `services/catalog-service/alembic/versions/c1a7e4d92f60_add_outbox_lease_and_inbox_message.py` | Not Started |  |
| `services/catalog-service/alembic/versions/c3774c547114_create_laptop_metrics_topsis_table.py` | Not Started |  |
| `services/catalog-service/alembic/versions/c9f4a1d7b2e6_add_decoupled_metrics_scores.py` | Not Started |  |
| `services/catalog-service/alembic/versions/e813a529873a_create_outbox_message_table.py` | Not Started |  |
| `services/catalog-service/alembic/versions/f3b9c2d7a8e4_create_laptop_review_source.py` | Not Started |  |
| `services/catalog-service/alembic.ini` | Not Started |  |
| `services/catalog-service/app/__init__.py` | Not Started |  |
| `services/catalog-service/app/api/__init__.py` | Not Started |  |
| `services/catalog-service/app/api/dependencies/anti_scraping.py` | Findings Identified | SEC-012 |
| `services/catalog-service/app/api/errors.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/api/middlewares/__init__.py` | Not Started |  |
| `services/catalog-service/app/api/middlewares/correlation_id.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/api/middlewares/response_cache.py` | Findings Identified | SEC-015 |
| `services/catalog-service/app/api/routes/catalog.py` | Findings Identified | SEC-012 |
| `services/catalog-service/app/api/routes/health.py` | Findings Identified | SEC-016 |
| `services/catalog-service/app/api/routes/recommendations.py` | Findings Identified | SEC-012 |
| `services/catalog-service/app/api/routes/scraping.py` | Findings Identified | SEC-010 |
| `services/catalog-service/app/api/routes/share.py` | Findings Identified | SEC-011 |
| `services/catalog-service/app/common/__init__.py` | Not Started |  |
| `services/catalog-service/app/common/cache/__init__.py` | Not Started |  |
| `services/catalog-service/app/common/cache/config.py` | Not Started |  |
| `services/catalog-service/app/common/cache/memory.py` | Not Started |  |
| `services/catalog-service/app/common/cache/provider.py` | Not Started |  |
| `services/catalog-service/app/common/cache/redis.py` | Not Started |  |
| `services/catalog-service/app/common/cursor.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/common/logger/__init__.py` | Not Started |  |
| `services/catalog-service/app/common/logger/config.py` | Not Started |  |
| `services/catalog-service/app/common/logger/context.py` | Not Started |  |
| `services/catalog-service/app/common/logger/formatters.py` | Not Started |  |
| `services/catalog-service/app/common/logger/service.py` | Not Started |  |
| `services/catalog-service/app/common/messaging/__init__.py` | Not Started |  |
| `services/catalog-service/app/common/messaging/contract.py` | Not Started |  |
| `services/catalog-service/app/common/messaging/rabbitmq.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/common/resilience/__init__.py` | Not Started |  |
| `services/catalog-service/app/common/resilience/boundary.py` | Not Started |  |
| `services/catalog-service/app/common/resilience/circuit_breaker.py` | Not Started |  |
| `services/catalog-service/app/common/resilience/models.py` | Not Started |  |
| `services/catalog-service/app/common/resilience/quarantine.py` | Not Started |  |
| `services/catalog-service/app/common/review_text.py` | Not Started |  |
| `services/catalog-service/app/common/storage/__init__.py` | Not Started |  |
| `services/catalog-service/app/common/storage/base.py` | Not Started |  |
| `services/catalog-service/app/common/storage/exceptions.py` | Not Started |  |
| `services/catalog-service/app/common/storage/factory.py` | Not Started |  |
| `services/catalog-service/app/common/storage/models.py` | Not Started |  |
| `services/catalog-service/app/common/storage/s3.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/core/__init__.py` | Not Started |  |
| `services/catalog-service/app/core/config.py` | Findings Identified | SEC-012, SEC-016 |
| `services/catalog-service/app/core/database.py` | Not Started |  |
| `services/catalog-service/app/core/messaging_config.py` | Not Started |  |
| `services/catalog-service/app/core/storage_config.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/domain/__init__.py` | Not Started |  |
| `services/catalog-service/app/domain/gpu_power_policy.py` | Not Started |  |
| `services/catalog-service/app/domain/hardware_warnings.py` | Not Started |  |
| `services/catalog-service/app/domain/pricing.py` | Not Started |  |
| `services/catalog-service/app/domain/recommender/__init__.py` | Not Started |  |
| `services/catalog-service/app/domain/recommender/explainer.py` | Not Started |  |
| `services/catalog-service/app/domain/recommender/personas.py` | Not Started |  |
| `services/catalog-service/app/domain/recommender/topsis.py` | Not Started |  |
| `services/catalog-service/app/domain/reviews/__init__.py` | Not Started |  |
| `services/catalog-service/app/domain/reviews/chassis.py` | Not Started |  |
| `services/catalog-service/app/domain/reviews/chassis_material.py` | Not Started |  |
| `services/catalog-service/app/domain/reviews/sources.py` | Not Started |  |
| `services/catalog-service/app/domain/security/__init__.py` | Not Started |  |
| `services/catalog-service/app/domain/security/anti_scraping.py` | Not Started |  |
| `services/catalog-service/app/domain/security/request_nonce.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/domain/share/__init__.py` | Not Started |  |
| `services/catalog-service/app/domain/share/og_card.py` | Findings Identified | SEC-011 |
| `services/catalog-service/app/jobs/__init__.py` | Not Started |  |
| `services/catalog-service/app/jobs/base_cli.py` | Not Started |  |
| `services/catalog-service/app/jobs/batch_watcher.py` | Not Started |  |
| `services/catalog-service/app/jobs/outbox_relay.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/jobs/price_sync_cron.py` | Not Started |  |
| `services/catalog-service/app/jobs/scraping_cron.py` | Not Started |  |
| `services/catalog-service/app/main.py` | Findings Identified | SEC-013, SEC-015 |
| `services/catalog-service/app/models/__init__.py` | Not Started |  |
| `services/catalog-service/app/models/base.py` | Not Started |  |
| `services/catalog-service/app/models/community_pro_con.py` | Not Started |  |
| `services/catalog-service/app/models/inbox.py` | Not Started |  |
| `services/catalog-service/app/models/laptop.py` | Not Started |  |
| `services/catalog-service/app/models/metrics.py` | Not Started |  |
| `services/catalog-service/app/models/offer.py` | Not Started |  |
| `services/catalog-service/app/models/outbox.py` | Not Started |  |
| `services/catalog-service/app/models/review_source.py` | Not Started |  |
| `services/catalog-service/app/models/scraping.py` | Not Started |  |
| `services/catalog-service/app/repositories/__init__.py` | Not Started |  |
| `services/catalog-service/app/repositories/anti_scraping_repository.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/repositories/base.py` | Not Started |  |
| `services/catalog-service/app/repositories/batch_log_repository.py` | Not Started |  |
| `services/catalog-service/app/repositories/community_pro_con_repository.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/repositories/inbox_repository.py` | Not Started |  |
| `services/catalog-service/app/repositories/laptop_repository.py` | Findings Identified | SEC-017 |
| `services/catalog-service/app/repositories/offer_repository.py` | Not Started |  |
| `services/catalog-service/app/repositories/outbox_repository.py` | Not Started |  |
| `services/catalog-service/app/repositories/pointer_repository.py` | Not Started |  |
| `services/catalog-service/app/repositories/price_history_repository.py` | Not Started |  |
| `services/catalog-service/app/repositories/review_source_persistence.py` | Not Started |  |
| `services/catalog-service/app/repositories/seeder.py` | Not Started |  |
| `services/catalog-service/app/schemas/__init__.py` | Not Started |  |
| `services/catalog-service/app/schemas/common.py` | Not Started |  |
| `services/catalog-service/app/schemas/events.py` | Not Started |  |
| `services/catalog-service/app/schemas/health.py` | Not Started |  |
| `services/catalog-service/app/schemas/laptop.py` | Not Started |  |
| `services/catalog-service/app/schemas/price_sync.py` | Not Started |  |
| `services/catalog-service/app/schemas/recommendation.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/schemas/reviews_s3.py` | Not Started |  |
| `services/catalog-service/app/schemas/scraping.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/services/__init__.py` | Not Started |  |
| `services/catalog-service/app/services/ai_recommender_client.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/services/catalog_ingestion_service.py` | Not Started |  |
| `services/catalog-service/app/services/catalog_metrics_service.py` | Not Started |  |
| `services/catalog-service/app/services/catalog_query_service.py` | Not Started |  |
| `services/catalog-service/app/services/messaging_consumer.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/services/metrics_engine.py` | Not Started |  |
| `services/catalog-service/app/services/price_sync_service.py` | Not Started |  |
| `services/catalog-service/app/services/recommendation_service.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/services/review_intelligence_service.py` | Findings Identified | SEC-010 |
| `services/catalog-service/app/services/review_target_mapper.py` | Not Started |  |
| `services/catalog-service/app/services/scraper_client.py` | Inspected | Reviewed cleanly |
| `services/catalog-service/app/services/share_service.py` | Findings Identified | SEC-014 |
| `services/catalog-service/data/cleaned_and_enriched_chassis_reviews_v6.json` | Excluded With Justification (Large data dump >200KB) |  |
| `services/catalog-service/data/cpu_benchmarks.json` | Not Started |  |
| `services/catalog-service/data/gpu_benchmarks.json` | Not Started |  |
| `services/catalog-service/data/reviews_deduplicated_v6.json` | Excluded With Justification (Large data dump >200KB) |  |
| `services/catalog-service/Dockerfile` | Inspected | Reviewed cleanly |
| `services/catalog-service/pyproject.toml` | Inspected | Reviewed cleanly |
| `services/catalog-service/requirements.txt` | Findings Identified | SEC-029 |
| `services/catalog-service/ruff.toml` | Not Started |  |
| `services/catalog-service/scraping input/unified_catalog_latest.json` | Excluded With Justification (Large data dump >200KB) |  |
| `services/catalog-service/scripts/__init__.py` | Not Started |  |
| `services/catalog-service/scripts/backfill_gpu_tgp_tiers.py` | Not Started |  |
| `services/catalog-service/scripts/cleanup_ghost_reviews.py` | Not Started |  |
| `services/catalog-service/scripts/run_catalog_seeder.py` | Not Started |  |
| `services/catalog-service/scripts/run_metrics_enrichment.py` | Not Started |  |
| `services/catalog-service/scripts/run_price_sync_cron.py` | Not Started |  |
| `services/catalog-service/scripts/run_reviews_cron.py` | Not Started |  |
| `services/catalog-service/scripts/run_scraping_cron.py` | Not Started |  |
| `services/catalog-service/tests/__init__.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/conftest.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_anti_scraping.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_api_app_logic.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_api_errors.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_cache_provider.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_catalog_ingestion_service.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_catalog_routes.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_catalog_seeder.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_chassis_target_resolver.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_cli_job_runners.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_community_pros_cons.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_dual_impact_recommender.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_events.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_gpu_power_policy.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_hardware_warnings.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_health.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_inbox_consumer_idempotency.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_inbox_repository.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_logger.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_messaging_consumer.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_metrics_engine.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_models.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_outbox_relay.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_outbox_repository.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_outbox_self_healing.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_price_history_domain.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_price_history_service.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_price_sync_cron.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_price_sync_outbox.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_price_sync_service.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_pricing_domain.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_rabbitmq_broker.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_recommendation_routes.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_repositories.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_resilience.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_review_batch_schema.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_review_chassis_ingestion.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_review_intelligence.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_review_s3_schema.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_review_sources_domain.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_review_sources_persistence.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_scraper_client_security.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_scraping_cron.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_scraping_routes.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_share_og_card.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_storage.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/catalog-service/tests/test_topsis_recommender.py` | Excluded With Justification (Test / EF Designer) |  |

## scraper-service (253 files)

| File | Status | Notes |
| :--- | :--- | :--- |
| `services/scraper-service/.env.example` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/__init__.py` | Not Started |  |
| `services/scraper-service/app/api/__init__.py` | Not Started |  |
| `services/scraper-service/app/api/dependencies.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/api/deps.py` | Not Started |  |
| `services/scraper-service/app/api/middlewares/__init__.py` | Not Started |  |
| `services/scraper-service/app/api/middlewares/api_key_auth.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/api/routes/__init__.py` | Not Started |  |
| `services/scraper-service/app/api/routes/price_monitor.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/api/routes/scrape.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/cli.py` | Not Started |  |
| `services/scraper-service/app/common/__init__.py` | Not Started |  |
| `services/scraper-service/app/common/cache/__init__.py` | Not Started |  |
| `services/scraper-service/app/common/cache/memory.py` | Not Started |  |
| `services/scraper-service/app/common/cache/provider.py` | Not Started |  |
| `services/scraper-service/app/common/cache/redis.py` | Not Started |  |
| `services/scraper-service/app/common/email/__init__.py` | Not Started |  |
| `services/scraper-service/app/common/email/service.py` | Findings Identified | SEC-020 |
| `services/scraper-service/app/common/logger/__init__.py` | Not Started |  |
| `services/scraper-service/app/common/logger/config.py` | Not Started |  |
| `services/scraper-service/app/common/logger/context.py` | Not Started |  |
| `services/scraper-service/app/common/logger/formatters.py` | Not Started |  |
| `services/scraper-service/app/common/logger/service.py` | Not Started |  |
| `services/scraper-service/app/common/messaging/__init__.py` | Not Started |  |
| `services/scraper-service/app/common/messaging/contract.py` | Not Started |  |
| `services/scraper-service/app/common/messaging/inbox.py` | Not Started |  |
| `services/scraper-service/app/common/messaging/rabbitmq.py` | Not Started |  |
| `services/scraper-service/app/common/resilience/__init__.py` | Not Started |  |
| `services/scraper-service/app/common/resilience/boundary.py` | Not Started |  |
| `services/scraper-service/app/common/resilience/circuit_breaker.py` | Not Started |  |
| `services/scraper-service/app/common/resilience/models.py` | Not Started |  |
| `services/scraper-service/app/common/resilience/quarantine.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/common/storage/__init__.py` | Not Started |  |
| `services/scraper-service/app/common/storage/base.py` | Not Started |  |
| `services/scraper-service/app/common/storage/exceptions.py` | Not Started |  |
| `services/scraper-service/app/common/storage/factory.py` | Not Started |  |
| `services/scraper-service/app/common/storage/models.py` | Not Started |  |
| `services/scraper-service/app/common/storage/s3.py` | Not Started |  |
| `services/scraper-service/app/core/__init__.py` | Not Started |  |
| `services/scraper-service/app/core/cache_config.py` | Not Started |  |
| `services/scraper-service/app/core/classifier.py` | Not Started |  |
| `services/scraper-service/app/core/constants.py` | Not Started |  |
| `services/scraper-service/app/core/email_config.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/core/messaging_config.py` | Findings Identified | SEC-022 |
| `services/scraper-service/app/core/normalizer.py` | Not Started |  |
| `services/scraper-service/app/core/patterns/__init__.py` | Not Started |  |
| `services/scraper-service/app/core/patterns/engine.py` | Not Started |  |
| `services/scraper-service/app/core/patterns/models.py` | Not Started |  |
| `services/scraper-service/app/core/patterns/registry.py` | Not Started |  |
| `services/scraper-service/app/core/patterns/title_extractor.py` | Not Started |  |
| `services/scraper-service/app/core/security_config.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/core/slack_config.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/core/sovereign_config.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/core/storage_config.py` | Not Started |  |
| `services/scraper-service/app/domain/__init__.py` | Not Started |  |
| `services/scraper-service/app/domain/catalog/__init__.py` | Not Started |  |
| `services/scraper-service/app/domain/catalog/sovereign_prompt.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/__init__.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/community_queries.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/identity.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/models.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/queries.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/relevance.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/subject.py` | Not Started |  |
| `services/scraper-service/app/domain/reviews/vocabulary.py` | Not Started |  |
| `services/scraper-service/app/engine/__init__.py` | Not Started |  |
| `services/scraper-service/app/engine/base.py` | Not Started |  |
| `services/scraper-service/app/engine/scrapling_engine.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/infrastructure/__init__.py` | Not Started |  |
| `services/scraper-service/app/infrastructure/sovereigneg_client.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/main.py` | Findings Identified | SEC-021 |
| `services/scraper-service/app/matching/__init__.py` | Not Started |  |
| `services/scraper-service/app/matching/combiner.py` | Not Started |  |
| `services/scraper-service/app/matching/disjoint_set.py` | Not Started |  |
| `services/scraper-service/app/matching/fingerprint.py` | Not Started |  |
| `services/scraper-service/app/matching/fusion.py` | Not Started |  |
| `services/scraper-service/app/matching/models.py` | Not Started |  |
| `services/scraper-service/app/matching/normalizer.py` | Not Started |  |
| `services/scraper-service/app/notifications/__init__.py` | Not Started |  |
| `services/scraper-service/app/notifications/builder.py` | Not Started |  |
| `services/scraper-service/app/notifications/service.py` | Not Started |  |
| `services/scraper-service/app/notifications/slack.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/notifications/templates.py` | Not Started |  |
| `services/scraper-service/app/pipeline/__init__.py` | Not Started |  |
| `services/scraper-service/app/pipeline/ai_fallback/__init__.py` | Not Started |  |
| `services/scraper-service/app/pipeline/ai_fallback/base.py` | Not Started |  |
| `services/scraper-service/app/pipeline/ai_fallback/gliner_onnx.py` | Findings Identified | SEC-022 |
| `services/scraper-service/app/pipeline/ai_fallback/nuextract.py` | Findings Identified | SEC-022 |
| `services/scraper-service/app/pipeline/catalog_pipeline.py` | Not Started |  |
| `services/scraper-service/app/pipeline/cpu_anchor.py` | Not Started |  |
| `services/scraper-service/app/pipeline/data/cpu_specs.json` | Not Started |  |
| `services/scraper-service/app/pipeline/data/cpu_specs.py` | Not Started |  |
| `services/scraper-service/app/pipeline/data/gpu_specs.json` | Not Started |  |
| `services/scraper-service/app/pipeline/data/gpu_specs.py` | Not Started |  |
| `services/scraper-service/app/pipeline/data/specs_alias_dict.json` | Excluded With Justification (Large data dump >200KB) |  |
| `services/scraper-service/app/pipeline/deterministic.py` | Not Started |  |
| `services/scraper-service/app/pipeline/envelope_normalizer.py` | Not Started |  |
| `services/scraper-service/app/pipeline/gpu_anchor.py` | Not Started |  |
| `services/scraper-service/app/pipeline/icecat/__init__.py` | Not Started |  |
| `services/scraper-service/app/pipeline/icecat/api_service.py` | Not Started |  |
| `services/scraper-service/app/pipeline/icecat/enricher.py` | Not Started |  |
| `services/scraper-service/app/pipeline/icecat/search_service.py` | Not Started |  |
| `services/scraper-service/app/pipeline/icecat/web_spec_service.py` | Not Started |  |
| `services/scraper-service/app/pipeline/llm_auditor.py` | Not Started |  |
| `services/scraper-service/app/pipeline/ocr/__init__.py` | Not Started |  |
| `services/scraper-service/app/pipeline/ocr/engine.py` | Not Started |  |
| `services/scraper-service/app/pipeline/orchestrator.py` | Not Started |  |
| `services/scraper-service/app/pipeline/physical_validator.py` | Not Started |  |
| `services/scraper-service/app/pipeline/provenance.py` | Not Started |  |
| `services/scraper-service/app/pipeline/raw_storage.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/pipeline/run_compumarts.py` | Not Started |  |
| `services/scraper-service/app/pipeline/sanitizer.py` | Not Started |  |
| `services/scraper-service/app/pipeline/schema.py` | Not Started |  |
| `services/scraper-service/app/pipeline/sovereign_pipeline.py` | Not Started |  |
| `services/scraper-service/app/price_monitor/__init__.py` | Not Started |  |
| `services/scraper-service/app/price_monitor/extractors.py` | Not Started |  |
| `services/scraper-service/app/price_monitor/models.py` | Findings Identified | SEC-018 |
| `services/scraper-service/app/price_monitor/service.py` | Findings Identified | SEC-018 |
| `services/scraper-service/app/schemas/__init__.py` | Not Started |  |
| `services/scraper-service/app/schemas/email.py` | Not Started |  |
| `services/scraper-service/app/schemas/events.py` | Not Started |  |
| `services/scraper-service/app/schemas/laptop.py` | Not Started |  |
| `services/scraper-service/app/schemas/orchestrator.py` | Findings Identified | SEC-019 |
| `services/scraper-service/app/schemas/reviews_s3.py` | Not Started |  |
| `services/scraper-service/app/scrapers/__init__.py` | Not Started |  |
| `services/scraper-service/app/scrapers/asus.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/scrapers/base.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/scrapers/gigabyte.py` | Not Started |  |
| `services/scraper-service/app/scrapers/hp.py` | Not Started |  |
| `services/scraper-service/app/scrapers/lenovo.py` | Not Started |  |
| `services/scraper-service/app/services/__init__.py` | Not Started |  |
| `services/scraper-service/app/services/asus_scraper_service.py` | Not Started |  |
| `services/scraper-service/app/services/gigabyte_scraper_service.py` | Not Started |  |
| `services/scraper-service/app/services/hp_scraper_service.py` | Not Started |  |
| `services/scraper-service/app/services/lenovo_scraper_service.py` | Not Started |  |
| `services/scraper-service/app/services/messaging_consumer.py` | Findings Identified | SEC-018 |
| `services/scraper-service/app/services/orchestrator.py` | Findings Identified | SEC-019 |
| `services/scraper-service/app/services/reviews/__init__.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/cache.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/chassis_key.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/collector.py` | Findings Identified | SEC-019 |
| `services/scraper-service/app/services/reviews/community/__init__.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/community/arabhardware.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/community/collector.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/community/contracts.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/community/filters.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/community/http.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/services/reviews/community/laptopmag.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/community/level1techs.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/contracts.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/mapper.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/youtube/__init__.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/youtube/collector.py` | Not Started |  |
| `services/scraper-service/app/services/reviews/youtube/search.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/services/reviews/youtube/transcript.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/stores/__init__.py` | Not Started |  |
| `services/scraper-service/app/stores/amazon.py` | Not Started |  |
| `services/scraper-service/app/stores/base.py` | Not Started |  |
| `services/scraper-service/app/stores/btech.py` | Not Started |  |
| `services/scraper-service/app/stores/compumarts.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/stores/elbadr.py` | Not Started |  |
| `services/scraper-service/app/stores/noon.py` | Not Started |  |
| `services/scraper-service/app/stores/registry.py` | Not Started |  |
| `services/scraper-service/app/stores/sigma.py` | Inspected | Reviewed cleanly |
| `services/scraper-service/app/stores/tradeline.py` | Not Started |  |
| `services/scraper-service/app/stores/twob.py` | Not Started |  |
| `services/scraper-service/cookies.txt` | Excluded With Justification (Gitignored local cookie state — never expose credentials) | Excluded per policy |
| `services/scraper-service/Dockerfile` | Inspected | Reviewed cleanly |
| `services/scraper-service/htmlcov/status.json` | Excluded With Justification (Generated coverage HTML report artifact) | Excluded per policy |
| `services/scraper-service/pyproject.toml` | Inspected | Reviewed cleanly |
| `services/scraper-service/requirements.txt` | Findings Identified | SEC-029 |
| `services/scraper-service/ruff.toml` | Not Started |  |
| `services/scraper-service/scripts/apply_audit_fixes.py` | Not Started |  |
| `services/scraper-service/scripts/apply_post_audit_fixes.py` | Not Started |  |
| `services/scraper-service/scripts/icecat_catalog_matcher.py` | Not Started |  |
| `services/scraper-service/scripts/patch_catalog_v6.py` | Not Started |  |
| `services/scraper-service/scripts/run_icecat_enrichment.py` | Not Started |  |
| `services/scraper-service/scripts/run_llm_auditor.py` | Not Started |  |
| `services/scraper-service/scripts/run_price_monitor.py` | Not Started |  |
| `services/scraper-service/scripts/search_laptop_nulls_ddg.py` | Not Started |  |
| `services/scraper-service/store_compumarts.json` | Excluded With Justification (Large data dump >200KB) |  |
| `services/scraper-service/tests/fixtures/compumarts_138_raw_catalog.json` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/fixtures/elbadr_23_raw_catalog.json` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/fixtures/regression_laptops.json` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/fixtures/sigma_10_raw_catalog.json` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_acer_predator_spec_routing.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_compumarts_138_offline_accuracy.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_compumarts_parsing.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_elbadr_23_offline_accuracy.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_generic_ocr_fallback.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_gpu_anchor.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_icecat_enricher.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_llm_auditor_circuit_breaker.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_nuextract_onnx.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_pipeline_e2e.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_pipeline_filtering_gate.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_pipeline_repairs.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_sigma_offline_accuracy.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_sovereign_branching.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_sovereign_prompt_and_extraction.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/pipeline/test_sovereigneg_client.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/price_monitor/test_price_monitor.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_collector_service.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_community_collector.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_community_platform_scrapers.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_community_queries.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_device_filter.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_identity.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_mapper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_review_relevance.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_review_s3_schema.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_review_schema.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_reviews_persistent_cache.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/reviews/test_youtube_resilience.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_amazon_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_api_price_monitor.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_api_scrape.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_api_security.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_asus_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_brand_services_and_orchestrator.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_btech_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_cache_provider.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_catalog_combiner.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_compumarts_orchestrator_pipeline.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_compumarts_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_elbadr_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_email_and_orchestrator_schemas.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_email_service.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_engine_and_core.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_events.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_gigabyte_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_hp_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_inbox_deduplicator.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_lenovo_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_logger.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_messaging_consumer.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_messaging_consumer_deduplication.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_noon_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_pattern_engine.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_phase5_title_and_engine.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_price_monitor_service_and_extractors.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_product_classifier.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_rabbitmq_broker.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_resilience.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_retail_stores_deep.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_schemas_and_models.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_sigma_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_skipped_laptops.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_slack_notifications.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_storage_service.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_stores_base_and_registry.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_tradeline_scraper.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/scraper-service/tests/test_twob_scraper.py` | Excluded With Justification (Test / EF Designer) |  |

## ai-recommender-service (84 files)

| File | Status | Notes |
| :--- | :--- | :--- |
| `services/ai-recommender-service/.env.example` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/api/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/api/app.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/api/dependencies.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/api/middlewares/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/api/middlewares/api_key_auth.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/api/routes.py` | Findings Identified | SEC-023, SEC-025 |
| `services/ai-recommender-service/app/api/schemas.py` | Findings Identified | SEC-023, SEC-025 |
| `services/ai-recommender-service/app/common/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/common/cache/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/common/cache/memory.py` | Not Started |  |
| `services/ai-recommender-service/app/common/cache/provider.py` | Not Started |  |
| `services/ai-recommender-service/app/common/cache/redis.py` | Not Started |  |
| `services/ai-recommender-service/app/common/logger/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/common/logger/config.py` | Not Started |  |
| `services/ai-recommender-service/app/common/logger/context.py` | Not Started |  |
| `services/ai-recommender-service/app/common/logger/formatters.py` | Not Started |  |
| `services/ai-recommender-service/app/common/logger/service.py` | Not Started |  |
| `services/ai-recommender-service/app/common/messaging/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/common/messaging/contract.py` | Not Started |  |
| `services/ai-recommender-service/app/common/messaging/inbox.py` | Not Started |  |
| `services/ai-recommender-service/app/common/messaging/rabbitmq.py` | Not Started |  |
| `services/ai-recommender-service/app/common/storage/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/common/storage/base.py` | Not Started |  |
| `services/ai-recommender-service/app/common/storage/exceptions.py` | Not Started |  |
| `services/ai-recommender-service/app/common/storage/factory.py` | Not Started |  |
| `services/ai-recommender-service/app/common/storage/models.py` | Not Started |  |
| `services/ai-recommender-service/app/common/storage/s3.py` | Not Started |  |
| `services/ai-recommender-service/app/core/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/core/cache_config.py` | Not Started |  |
| `services/ai-recommender-service/app/core/messaging_config.py` | Findings Identified | SEC-025 |
| `services/ai-recommender-service/app/core/security_config.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/core/storage_config.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/enrichment/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/enrichment/chunking.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/enrichment/models.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/enrichment/scoring.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/metrics/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/metrics/scoring.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/recommendation/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/recommendation/topsis.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/recommendation/workloads.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/reviews/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/reviews/calibration.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/reviews/deduplication.py` | Not Started |  |
| `services/ai-recommender-service/app/domain/reviews/source_filter.py` | Not Started |  |
| `services/ai-recommender-service/app/infrastructure/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/infrastructure/chroma_repository.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/infrastructure/delta_cache_repository.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/infrastructure/fallback_catalog_repository.py` | Not Started |  |
| `services/ai-recommender-service/app/infrastructure/jina_embedder.py` | Findings Identified | SEC-024 |
| `services/ai-recommender-service/app/infrastructure/protocols.py` | Not Started |  |
| `services/ai-recommender-service/app/infrastructure/sovereigneg_client.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/schemas/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/schemas/events.py` | Not Started |  |
| `services/ai-recommender-service/app/services/__init__.py` | Not Started |  |
| `services/ai-recommender-service/app/services/messaging_consumer.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/services/recommendation_service.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/app/services/reviews_audit_service.py` | Not Started |  |
| `services/ai-recommender-service/app/services/reviews_enrichment_service.py` | Not Started |  |
| `services/ai-recommender-service/app/services/reviews_ingestion_service.py` | Not Started |  |
| `services/ai-recommender-service/app/services/reviews_pipeline_service.py` | Inspected | Reviewed cleanly |
| `services/ai-recommender-service/cleaned_and_enriched_chassis_reviews_v6.json` | Excluded With Justification (Large data dump >200KB) |  |
| `services/ai-recommender-service/Dockerfile` | Findings Identified | SEC-024 |
| `services/ai-recommender-service/enricher_delta_cache.json` | Not Started |  |
| `services/ai-recommender-service/requirements.txt` | Findings Identified | SEC-029 |
| `services/ai-recommender-service/reviews_deduplicated_v6.json` | Excluded With Justification (Large data dump >200KB) |  |
| `services/ai-recommender-service/scripts/benchmark_sovereigneg_reviews.py` | Not Started |  |
| `services/ai-recommender-service/scripts/enrich_catalog_cli.py` | Not Started |  |
| `services/ai-recommender-service/scripts/fetch_yt_transcripts.py` | Not Started |  |
| `services/ai-recommender-service/tests/conftest.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_api_security.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_cache_infra.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_characterization_enrichment.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_logger_infra.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_messaging_infra.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_recommendation_and_metrics_domain.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_review_source_filter.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_reviews_deduplication.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_reviews_pipeline_and_consumer.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/tests/test_storage_infra.py` | Excluded With Justification (Test / EF Designer) |  |
| `services/ai-recommender-service/unified_catalog_topsis_ready_v6.json` | Excluded With Justification (Large data dump >200KB) |  |

## edge-infra-ci (8 files)

| File | Status | Notes |
| :--- | :--- | :--- |
| `docker-compose.yml` | Findings Identified | SEC-001, SEC-026 |
| `dockerfile_security.rego` | Inspected | Reviewed cleanly |
| `nginx/conf.d/00-cloudflare-real-ip.conf` | Inspected | Reviewed cleanly |
| `nginx/conf.d/default.conf` | Findings Identified | SEC-027 |
| `nginx/nginx.conf` | Inspected | Reviewed cleanly |
| `nginx/snippets/security-headers.conf` | Findings Identified | SEC-027 |
| `.github/workflows/deploy_scraper_service.yaml` | Findings Identified | SEC-028 |
| `.github/workflows/scraper_service_ci.yaml` | Findings Identified | SEC-028 |
