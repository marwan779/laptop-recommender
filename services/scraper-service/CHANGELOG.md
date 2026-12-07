# Changelog

## [1.8.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-v1.7.0...scraper-service-v1.8.0) (2026-12-07)


### Features

* **catalog:** aggregate chassis review targets and emit reviews scrape command via outbox ([af394c4](https://github.com/marwan779/laptop-recommender/commit/af394c4379fb4ef7db525a37fba964120dff2710))
* **cleanup:** add script to reset ghost-reviewed laptops with no reviews ([151f3c0](https://github.com/marwan779/laptop-recommender/commit/151f3c0b094589d0adc5869220836cfe2195f645))
* **frontend:** display verified review source links in detail modal ([4b806b2](https://github.com/marwan779/laptop-recommender/commit/4b806b258080a76a1d20bd5c0b9d328d2849e549))
* integrate /score-prompt, 16 personas, and 14-column TOPSIS ranking ([6922d83](https://github.com/marwan779/laptop-recommender/commit/6922d83b1959d7cae99ff478350c8e61c198af1d))
* **messaging,catalog-service:** harden transactional inbox/outbox, retire internal cron loops, and fix stage-2 review & price-cache flows ([dc3d9b0](https://github.com/marwan779/laptop-recommender/commit/dc3d9b0d9f4d4209159d49171f92a842c3c83d73))
* **messaging:** implement transactional inbox, redis deduplication, and outbox lease recovery ([ac667ac](https://github.com/marwan779/laptop-recommender/commit/ac667ac0c8baa8126f74a70513eab52fcb4a1c34))
* **notifications-service:** add delivery safeguards and docs ([15782ee](https://github.com/marwan779/laptop-recommender/commit/15782ee829d3d2d90e0cd7c065d50daa8acadb85))
* **notifications:** centralize email and Slack delivery in a Go service ([086ef44](https://github.com/marwan779/laptop-recommender/commit/086ef44baa72f314901f436d5f101be3aebecc3a))
* **notifications:** replace email alerts with Slack webhook alerts ([6ecd4c5](https://github.com/marwan779/laptop-recommender/commit/6ecd4c5a4578a33e4afd071d87e7290aa00a4920))
* **pipeline,reviews,frontend:** add review source links end-to-end, checkpoint watchers, and matching guards ([7c848b4](https://github.com/marwan779/laptop-recommender/commit/7c848b49c87d446d1908d76d7362ca0545d56544))
* **pipeline:** add checkpoint modes, CLI watchers, and matching guards ([2cffee6](https://github.com/marwan779/laptop-recommender/commit/2cffee6ee592c3ff3ee25f1b7c73ca2a582d37d7))
* **reviews,ai-recommender:** integrate event-driven review enrichment, recommender delegation, and full-stack docker setup ([d53c7c1](https://github.com/marwan779/laptop-recommender/commit/d53c7c1a1fb2fa48ab2127dbac874b9c7c424688))
* **reviews:** add community reddit review collection and 4-layer relevance gating ([b9728f4](https://github.com/marwan779/laptop-recommender/commit/b9728f4b4473afb259bebc24d7169b2dbe19273a))
* **reviews:** add e2e test script, local artifact persistence, and update docs ([07f8ae4](https://github.com/marwan779/laptop-recommender/commit/07f8ae40cb6c81eba7ffc5058e4f91fc444f872e))
* **reviews:** add fail-open persistent evidence cache ([e4e9d6d](https://github.com/marwan779/laptop-recommender/commit/e4e9d6d08eccb02503968decfeae145527c0cea2))
* **reviews:** add review collector orchestrator with s3 upload and event dispatch ([6782423](https://github.com/marwan779/laptop-recommender/commit/678242315041e77a95aac1936721d27eaffb9558))
* **reviews:** add screen size to targets and multi-platform community scrapers ([df264d2](https://github.com/marwan779/laptop-recommender/commit/df264d2b0aece23c589b8f4c4ffc459cf9a3a135))
* **reviews:** carry matched chassis ids in review targets and add s3 reviews schema ([ff17a9b](https://github.com/marwan779/laptop-recommender/commit/ff17a9b669f0c8c6aef5bf5d627a5d73c033e0a2))
* **reviews:** filter non-laptop devices and dedupe YouTube video fetches ([2d3fb33](https://github.com/marwan779/laptop-recommender/commit/2d3fb334531318b3329e961539af3b71f3769b02))
* **reviews:** implement review target identity extraction and batching schemas ([44bc93b](https://github.com/marwan779/laptop-recommender/commit/44bc93bd93130d7aee96b918c7af31f1e082dfe3))
* **reviews:** propagate hardware specs envelope to scraper format a payload ([0b6d954](https://github.com/marwan779/laptop-recommender/commit/0b6d9545e9b7efbb9f52b0be4a1a5c313085cbe7))
* **reviews:** tighten evidence relevance gating across scraping and enrichment ([a2dee69](https://github.com/marwan779/laptop-recommender/commit/a2dee6964afd3ccf354a3c128e14cf9c61befac4))
* **scraper-service:** enforce X-API-Key middleware auth ([6bc8ad1](https://github.com/marwan779/laptop-recommender/commit/6bc8ad197db65f6a5084a3d87ee943ddaa363a94))
* **scraper:** add SovereignEG dual-source LLM pipeline for small Level 2 batches ([f4e23e2](https://github.com/marwan779/laptop-recommender/commit/f4e23e2afd56452004df86767955967cb6d461ce))
* **scraper:** route small Level 2 batches through SovereignEG dual-source extraction ([7472b52](https://github.com/marwan779/laptop-recommender/commit/7472b52403c48ef56b7ed26e2a5fd30ab9fa242c))
* **security:** harden frontend auth, nginx gateway, anti-scraping guards, and scraper CI ([01b608e](https://github.com/marwan779/laptop-recommender/commit/01b608e24e507222ff8f220ed0a65ccdaab65714))
* **share:** add social share landing pages and dynamic OG cards ([7b95f8c](https://github.com/marwan779/laptop-recommender/commit/7b95f8cdbe83a4afdfa0dacc86637e75152cd976))
* social share previews, availability-aware pricing, and frontend polish ([89cb0bb](https://github.com/marwan779/laptop-recommender/commit/89cb0bb39b424ca02c5a3a119a3535030569e23b))


### Bug Fixes

* **catalog,scraper:** harden catalog pipeline failure handling and scraper auth ([a7966f2](https://github.com/marwan779/laptop-recommender/commit/a7966f28b7ad206c18b1c1e2148c5bc12ded6276))
* **ci:** remove disallowed apt upgrade and unused import in scraper-service ([179db1e](https://github.com/marwan779/laptop-recommender/commit/179db1e72e569950878d738154db12092e890da5))
* **ci:** unblock AI dependency audit and tidy scraper imports ([52d773e](https://github.com/marwan779/laptop-recommender/commit/52d773eec789adcebc78dee51c8b696aeab25e2e))
* **pricing:** prioritize stock transitions and harden extraction ([91a5da3](https://github.com/marwan779/laptop-recommender/commit/91a5da3f23059952521ba8646f4b26ca11250d8e))
* **reviews:** harden chassis grouping, deduplication, relevance filtering, and cookieless youtube scraping ([1e1dfd6](https://github.com/marwan779/laptop-recommender/commit/1e1dfd638549e11037b2ab59ee80c1290f8a201e))
* **reviews:** harden chassis key grouping, relevance filtering, deduplication, and cookieless scraping ([07efc07](https://github.com/marwan779/laptop-recommender/commit/07efc0739eaf5aa4f0409de5b00de74eef144c4c))
* **reviews:** repair review collection, enrichment, and metrics persistence flow ([790ff13](https://github.com/marwan779/laptop-recommender/commit/790ff1347bfda03d71b265c228e25a4850dbe4b1))
* **scraper-service:** allow pytest temp dirs for output writes ([a12fe6b](https://github.com/marwan779/laptop-recommender/commit/a12fe6b3fc3a8ebb90d121082471d7c18c390cef))
* **scraper:** guard against iGPU overriding discrete GPU in product titles ([44859a8](https://github.com/marwan779/laptop-recommender/commit/44859a80156d6c081132c7069e84570bc1f0515f))
* **scraper:** harden SovereignEG pipeline accuracy and batch-size routing ([c891ec3](https://github.com/marwan779/laptop-recommender/commit/c891ec36de40d73fd9ff0252d3d109c6e642cb9e))
* **scraper:** harden the runtime image and preserve output access ([6abd634](https://github.com/marwan779/laptop-recommender/commit/6abd63477a1bc28801cc838cdfaba50fe29a5ccd))
* **security:** close critical audit findings and harden authentication ([bed8c90](https://github.com/marwan779/laptop-recommender/commit/bed8c90bf6833c5a4524299409ae77b874b29afa))
* **security:** remediate audit findings across services and CI ([092eb02](https://github.com/marwan779/laptop-recommender/commit/092eb025a30fb346ba2de367ef3c47d8cecf41af))
* **security:** resolve bandit alerts and harden scraper image scan ([71cc425](https://github.com/marwan779/laptop-recommender/commit/71cc4251ee5856913086df7fe77f0b21cce5a03e))


### Reverts

* **scraper-service:** drop OS package upgrade from image build ([b8fb0fe](https://github.com/marwan779/laptop-recommender/commit/b8fb0fe1368f9b3baed80139194bfb8c43dcc503))

## [1.7.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-v1.6.1...scraper-service-v1.7.0) (2026-11-05)


### Features

* **ai-fallback:** upgrade extraction model to nuextract-2.0-2b with dynamic vlm support ([932faf5](https://github.com/marwan779/laptop-recommender/commit/932faf57bb0d4482094fec0149b6ccbd78b902cb))
* **catalog-service:** add price sync cron job and configure environment-based schedules ([da8642d](https://github.com/marwan779/laptop-recommender/commit/da8642d8d5f2ac6b6dbf36227fdcc6a17707fcbb))
* **catalog-service:** implement catalog ingestion pipeline and database seeder repository ([c9c782a](https://github.com/marwan779/laptop-recommender/commit/c9c782a05070ea083ce783f110cd047c5811258d))
* **catalog-service:** implement clean architecture catalog ingestion pipeline and database seeder ([4f82bb3](https://github.com/marwan779/laptop-recommender/commit/4f82bb3dbe308a6966eface01aa0e4b4cd001711))
* **catalog-service:** modernize async db layer, scoring models, and tooling ([9523bac](https://github.com/marwan779/laptop-recommender/commit/9523bac89ce16d77101bb7d6d3c3fade14f2816c))
* implement 8-metric hardware scoring engine, icecat spec enrichment, and core catalog infrastructure ([c787f06](https://github.com/marwan779/laptop-recommender/commit/c787f0693732da13e711b374bcd1c9df5e0117f7))
* implement lightweight price monitor worker, catalog sync, and cron schedulers ([99bc74a](https://github.com/marwan779/laptop-recommender/commit/99bc74a3ee46aa175119142ad07b23e4619211e4))
* **matching:** add hardware and display guards to multi-store catalog combiner ([27863bc](https://github.com/marwan779/laptop-recommender/commit/27863bcdc101a8317a745ce09726685d0186129d))
* **matching:** implement multi-store catalog combiner and deduplication engine ([23edd6d](https://github.com/marwan779/laptop-recommender/commit/23edd6dc7fab99b89a1aa7e5b1e1bc704ca7a8cb))
* **matching:** implement multi-store catalog combiner and deduplication engine ([da9edaf](https://github.com/marwan779/laptop-recommender/commit/da9edaf5ae5f417a8606587f7508b2738d7f01b7))
* **messaging:** implement rabbitmq event-driven pipeline and transactional outbox ([d74b183](https://github.com/marwan779/laptop-recommender/commit/d74b183006058bfd64cbba3cca887f7b05e6bb15))
* **pipeline:** add audit status flag, metadata tracking, and circuit breaker to llm auditor ([66755ef](https://github.com/marwan779/laptop-recommender/commit/66755ef61c32d61349d95ae8591bd588ca9e3b92))
* **pipeline:** add envelope prompt normalizer for storage and memory ([d00664c](https://github.com/marwan779/laptop-recommender/commit/d00664c9336b0d08d8e96fd1655ce59abb868b23))
* **pipeline:** add generic ocr fallback and integrate elbadr store into cli. ([85595f8](https://github.com/marwan779/laptop-recommender/commit/85595f8fa9a033b4a64615984d13684bd0566bd4))
* **pipeline:** add post-pipeline ground-truth LLM auditor with Gemini API ([f62b51d](https://github.com/marwan779/laptop-recommender/commit/f62b51d65d81f5a0a3e8230d584ac438fc3e71ef))
* **pipeline:** add post-pipeline ground-truth LLM auditor with Gemini API ([a697954](https://github.com/marwan779/laptop-recommender/commit/a6979544c7c2d696027ed7038637b03918c961e9))
* **pipeline:** add storage arithmetic and group raw specs to LLM auditor ([7ad39b3](https://github.com/marwan779/laptop-recommender/commit/7ad39b3a830b54f2598c71c52adf394f1bf8ecfb))
* **pipeline:** add streaming layer 8 llm auditor buffer and daily quota circuit breaker ([7bb2598](https://github.com/marwan779/laptop-recommender/commit/7bb2598103665f9a8a3120af2d485c49237af77c))
* **pipeline:** add v6 post-audit catalog patcher script ([cec7c25](https://github.com/marwan779/laptop-recommender/commit/cec7c2538713bb002b6cb8fc9d136be4928c1630))
* **pipeline:** enrich catalog with deterministic hardware metrics and preserve store pointers ([1361269](https://github.com/marwan779/laptop-recommender/commit/1361269fb1b2f101ce07292786f59c0af7ca25c6))
* **pipeline:** expand icecat schema mapping and enforce store-first spec normalization ([3e6e65a](https://github.com/marwan779/laptop-recommender/commit/3e6e65a24c42faf7b61cae7684e1cbce7903168b))
* **pipeline:** implement 7-layer extraction pipeline with nuextract-v1.5 gpu fallback ([610e21a](https://github.com/marwan779/laptop-recommender/commit/610e21a86341a778ef2cb841d9ddfd9de33bebbc))
* **pipeline:** implement 7-layer extraction with nuextract onnx and zero-defect routing ([040e22e](https://github.com/marwan779/laptop-recommender/commit/040e22e141fec3fe8bc230c167db9a1b5c8f4f03))
* **pipeline:** integrate elbadr store specifications and aliases ([a5e7e74](https://github.com/marwan779/laptop-recommender/commit/a5e7e74d5c99e580eec7aea2f940fd73fff88675))
* **pipeline:** integrate icecat spec enrichment and post-combiner targeted llm workflow ([9823edd](https://github.com/marwan779/laptop-recommender/commit/9823edd6ad979f5e90992f2679c82ab4e79634ff))
* **pipeline:** integrate sigma computer store into hardware extraction pipeline ([7861dcb](https://github.com/marwan779/laptop-recommender/commit/7861dcb0d0dd1a46e1510331abc3286ab956374f))
* **pipeline:** integrate sigma computer store into hardware extraction pipeline ([fe7477d](https://github.com/marwan779/laptop-recommender/commit/fe7477d1bcce765caff20ed58b3fa253fa21ef7f))
* **pipeline:** replace gemini with multi-provider qwen failover auditor ([1a7b2b7](https://github.com/marwan779/laptop-recommender/commit/1a7b2b7a3032e5240d33ddfc6bf1d3f64679beef))
* **price-monitor:** add lightweight price and stock monitor worker ([e98595b](https://github.com/marwan779/laptop-recommender/commit/e98595b48b940f586841d2af0d6e30c0df890d0b))
* **resilience:** implement global microservice error handler with dlq and circuit breaker ([f21a594](https://github.com/marwan779/laptop-recommender/commit/f21a59461437e956316b9de9b7bd5f575401479d))
* **resilience:** implement global microservice error handler with dlq and circuit breaker ([df762d9](https://github.com/marwan779/laptop-recommender/commit/df762d98ceb6b1f4d7d32b4f13ebecfc2ccf424d))
* **sandbox:** add targeted ai fallback script for high-entropy fields ([12338b8](https://github.com/marwan779/laptop-recommender/commit/12338b80dcbe7bb0bbd8bbe4f940624fc41c7fd3))
* **scraper-service:** add scrapling web spec fallback and standalone icecat enrichment runner ([d146b64](https://github.com/marwan779/laptop-recommender/commit/d146b64d64dd6b15b899a72b367f0945e5d79f74))
* **scraper-service:** define rabbitmq event schemas and contracts ([92a872d](https://github.com/marwan779/laptop-recommender/commit/92a872da410b01b5691dde0094c19c92248bcda0))
* **scraper-service:** implement configurable rabbitmq broker and message contract ([806e993](https://github.com/marwan779/laptop-recommender/commit/806e993dca8304369bfad2581cbfe23d672d9e43))
* **scraper-service:** use dynamic batch-id s3 keys for catalog artifacts ([ad02586](https://github.com/marwan779/laptop-recommender/commit/ad02586ff87cc27f69376f00a3a365c496672d3e))
* **scraper-service:** wire rabbitmq consumer and lifecycle to scraper orchestrator ([07d47ed](https://github.com/marwan779/laptop-recommender/commit/07d47ed3e95d6a31716443e245a7432bfba4419d))
* **scraper:** integrate 8-layer hardware extraction pipeline and clean up legacy sandboxes ([d0b0196](https://github.com/marwan779/laptop-recommender/commit/d0b01967336f3cb93033654936287de4df7bbfe3))
* **scraper:** integrate 8-layer hardware extraction pipeline into compumarts orchestrator ([387ad2d](https://github.com/marwan779/laptop-recommender/commit/387ad2d03260c3feabea23020b34b7b6a2e6deac))


### Bug Fixes

* **ci:** add openai dependency and adjust catalog extraction timing ceiling for ci runners ([2c17783](https://github.com/marwan779/laptop-recommender/commit/2c1778329b823b82b2ed2366e15e27070e020059))
* **fingerprint:** add missing newline at end of file in generate_canonical_id function ([ab3d97f](https://github.com/marwan779/laptop-recommender/commit/ab3d97fa650a54bbd9c7a2556e1fc3a336359390))
* **fingerprint:** ensure newline at end of file in generate_canonical_id function ([cb75b09](https://github.com/marwan779/laptop-recommender/commit/cb75b09bef0cbaa4c0b2dc0ad9e6cfcfadd69771))
* **ocr:** harden token sanitization and cross-platform font loading ([b43d592](https://github.com/marwan779/laptop-recommender/commit/b43d5928e6d32bfc27c4e5e403c3e3c093e76bab))
* **pipeline:** add missing re import in orchestrator and add nuextract benchmark script ([0eb61ca](https://github.com/marwan779/laptop-recommender/commit/0eb61cad2f3aaee0a7d613de49f266b67a720a08))
* **pipeline:** prevent marketing leakage into raw specs and enforce table precedence ([dd89dec](https://github.com/marwan779/laptop-recommender/commit/dd89deca450a8f61622e8d226326c0126bb1a51d))
* **pipeline:** resolve audit findings on power margins, displays, inputs, and catalog deduplication ([16b8188](https://github.com/marwan779/laptop-recommender/commit/16b8188958156fa0651007227bbb83ec2b326a41))
* **pipeline:** resolve catalog audit raw spec contradictions ([9868719](https://github.com/marwan779/laptop-recommender/commit/986871904ed838f93ed7c88bd322e368c2a2c090))
* **pipeline:** resolve catalog audit raw spec contradictions ([24ad190](https://github.com/marwan779/laptop-recommender/commit/24ad190d09c0e266365fb2651ec6d623c515b26f))
* **pipeline:** streamline llm auditor prompt and anchor discrete gpus over integrated ([34bbbfe](https://github.com/marwan779/laptop-recommender/commit/34bbbfe9ef7c445f57f8402f79f74dd395c6e293))
* **scraper-service:** preserve pipeline data json files in docker build context ([8a2c803](https://github.com/marwan779/laptop-recommender/commit/8a2c80304a39d0dfa871261b522eea1d5b084fa3))
* **scraper:** preserve watermark pointers on zero scrapes and fix soldered memory slots ([cd6b257](https://github.com/marwan779/laptop-recommender/commit/cd6b2572e5aa6768f144540796562b51be7e988e))

## [1.6.1](https://github.com/marwan779/laptop-recommender/compare/scraper-service-v1.6.0...scraper-service-v1.6.1) (2026-10-10)


### Bug Fixes

* **scraper-service:** correct playwright browsers path in dockerfile ([b058c78](https://github.com/marwan779/laptop-recommender/commit/b058c78e64299508505414c7c3e5bc64f9c93613))

## [1.6.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-v1.5.0...scraper-service-v1.6.0) (2026-10-03)


### Features

* **scraper:** add unit tests for catalog schemas and data models ([e6b4a60](https://github.com/marwan779/laptop-recommender/commit/e6b4a602107791696c29b251171e1e3effa45316))
* **scraper:** add unit tests for catalog schemas and data models ([2efad27](https://github.com/marwan779/laptop-recommender/commit/2efad27926a439b9d080224a6eb5f31c527113fd))


### Bug Fixes

* **scraper:** provide required product_url in RetailOffer test and add ModelNormalizer tests ([73dc864](https://github.com/marwan779/laptop-recommender/commit/73dc864bc251ad7223e54b6b3f5b614626cd919a))

## [1.5.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-v1.4.0...scraper-service-v1.5.0) (2026-10-03)


### Features

* **scraper:** add orchestrator unit tests and configure pre-release deployment flow ([f725121](https://github.com/marwan779/laptop-recommender/commit/f72512170f0ced43808231761b6b3a8ad1ec1557))

## [1.4.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-v1.3.0...scraper-service-v1.4.0) (2026-10-03)


### Features

* **scraper:** add /live liveness probe endpoint and backend unit tests ([b280688](https://github.com/marwan779/laptop-recommender/commit/b280688933d124188181d54b26710f5991c5a0aa))

## [1.3.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-v1.2.0...scraper-service-v1.3.0) (2026-10-03)


### Features

* **scraper:** add /ready readiness probe endpoint ([08ecaa2](https://github.com/marwan779/laptop-recommender/commit/08ecaa2df72ea96d237fa68c88837640c929927f))
* **scraper:** add /ready readiness probe endpoint ([002dbf7](https://github.com/marwan779/laptop-recommender/commit/002dbf7072c6f1ea22341147b26b7ebae6fe2082))

## [1.2.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-vv1.1.0...scraper-service-vv1.2.0) (2026-10-03)


### Features

* **scraper:** add /version metadata endpoint ([a31b920](https://github.com/marwan779/laptop-recommender/commit/a31b9202f64c2579a3968f785c6a7f867f6abe6e))

## [1.1.0](https://github.com/marwan779/laptop-recommender/compare/scraper-service-vv1.0.0...scraper-service-vv1.1.0) (2026-10-02)


### Features

* adding HP scraping service with Level 1 and Level 2 deep specs extraction ([fb4056f](https://github.com/marwan779/laptop-recommender/commit/fb4056f5332b0af76f0438e8a002ebae0977149a))
* adding Lenovo scrapping service. ([320f5b3](https://github.com/marwan779/laptop-recommender/commit/320f5b317801e8543d7df4920633e79175643922))
* **api:** implement asynchronous scraping endpoint and enhance request handling ([7ab485a](https://github.com/marwan779/laptop-recommender/commit/7ab485a8f12ec7a15a6bcace2f0e176f74f4d697))
* **docker:** update scrper service docker file to use multi stage to minimize image size, use non root user for security ([24f872b](https://github.com/marwan779/laptop-recommender/commit/24f872bd1f90a73743f6fd784391ca1a04dda833))
* implement 2B Egypt store scraper with Level 1, Level 2 specs, and watermark stopping ([1a5c602](https://github.com/marwan779/laptop-recommender/commit/1a5c6029dcb0247bfc3c3bfff5efc327bc55e72c))
* implement Compumarts store scraper with Level 1, Level 2 deep specs, and watermark stopping ([8fd426a](https://github.com/marwan779/laptop-recommender/commit/8fd426a79a7adb6b504bda63c11c2ab5319f35f0))
* implement El Badr Group store scraper with Level 1, Level 2 specs, and date_added watermark stopping ([36373aa](https://github.com/marwan779/laptop-recommender/commit/36373aa90b941153fd4e118fede2c96b8e8acde3))
* implement Sigma Computer store scraper with Level 1, Level 2 specs, and created_at watermark stopping ([8cb1bb9](https://github.com/marwan779/laptop-recommender/commit/8cb1bb9387b895da9b3fce2efa82ea06fc419723))
* **orchestrator:** bypass local disk persistence when upload_to_bucket is True to conserve server storage ([11ea33e](https://github.com/marwan779/laptop-recommender/commit/11ea33e1e76b9908919092dc3245f8f124e1027d))
* **scraper:** add latest_pointers to StoreCatalogResult and store scrapers ([9dc81a9](https://github.com/marwan779/laptop-recommender/commit/9dc81a95cb48c9233a65668cbc2dabe0a9f2d080))
* **scraper:** add ScrapeOrchestrator abstraction layer with unified BrandCatalogResult ([7214484](https://github.com/marwan779/laptop-recommender/commit/7214484ffd1e1c90fca2fdce985720d558a589c8))
* **scraper:** adopt pyproject.toml unifying mutmut, pytest, and coverage configurations ([8394a4e](https://github.com/marwan779/laptop-recommender/commit/8394a4ec33de8a2d02b711cadafee7d947e08813))
* **scraper:** enhance brand scraping logic and improve error handling for HP and GigaByte ([f206ccd](https://github.com/marwan779/laptop-recommender/commit/f206ccd8f93a2cf054aa80d96e7587461f307a86))
* **scraper:** enhance skipped laptop tracking and reporting across scrapers ([1008fe4](https://github.com/marwan779/laptop-recommender/commit/1008fe4b79b6ae5b752b6fa7a7bc3f90d3f43ccc))
* **scraper:** implement GigaByte brand scraper with Level 1 and Level 2 specs ([dfe9952](https://github.com/marwan779/laptop-recommender/commit/dfe99523309e63fbdc11f22a72edb92bd922f6d3))
* **scraper:** implement Tradeline Egypt store scraper with Level 1 and 2 specs ([312cca3](https://github.com/marwan779/laptop-recommender/commit/312cca3dae99e1e512e9d32e1b6daf3f380c1099))
* **scraper:** normalize max_pages handling and improve display messages across scrapers ([ee09e26](https://github.com/marwan779/laptop-recommender/commit/ee09e26774dede269c30bc988871308de8b51bd3))
* **scrapers:** implement Amazon, Noon, and B.TECH Egypt store scrapers ([5f5ed9d](https://github.com/marwan779/laptop-recommender/commit/5f5ed9d50356b13fdf34035aba89d9664155304f))
* **scraper:** update HP store data with new laptop details and remove end_date parameter ([4ab1472](https://github.com/marwan779/laptop-recommender/commit/4ab1472cbdeafe204e5b2d5c7b4f1915f4427a26))
* sort 2B catalog by Magento auto-incrementing entity_id descending for true chronological newest-first crawling and watermark stopping ([7d89ab7](https://github.com/marwan779/laptop-recommender/commit/7d89ab74eabcc917ea8ffed2b92fd4fd753e9c14))
* **storage:** add initial storage service implementation and dependency injection ([37e7f7d](https://github.com/marwan779/laptop-recommender/commit/37e7f7d1a3c3f45291fbe97081af1405170c8880))
* **storage:** implement object storage abstraction layer with AWS S3 provider and orchestrator integration ([d6000ce](https://github.com/marwan779/laptop-recommender/commit/d6000cebcc9276602b1cf3a79920fac53dd77ac5))
* **tradeline_store_service:** add macbook neo collection ([1c938b2](https://github.com/marwan779/laptop-recommender/commit/1c938b2d422519fb216a40ecc07822e68d94763d))
* **tradeline:** enhance accessory filtering and add skipped records logging ([02d300d](https://github.com/marwan779/laptop-recommender/commit/02d300d4147f70b45904c5afd893e6d13b467a3a))


### Bug Fixes

* **deps:** add beautifulsoup4 dependency and scraper test outputs ([4613c84](https://github.com/marwan779/laptop-recommender/commit/4613c8460a6672a46433155db0a528c307f184bd))
* **deps:** add boto3 dependency for AWS S3 object storage integration ([2f88cb8](https://github.com/marwan779/laptop-recommender/commit/2f88cb85b4ff58a896fa646f3121b74829da8cb1))
* **dockerfile:** add layer to install playwright chromium binaries that is needed for some stores and brands ([41fbc3c](https://github.com/marwan779/laptop-recommender/commit/41fbc3c030d2fe1dc687db0001c263c24ce1a1aa))
* **mutmut:** configure source_paths for app package and use mutmut results in pipeline ([f8b3658](https://github.com/marwan779/laptop-recommender/commit/f8b36585776775d206f3ae7b5534bcc0099f0897))
* **mutmut:** update pyproject.toml to source_paths and remove deprecated tests_dir ([1cbf723](https://github.com/marwan779/laptop-recommender/commit/1cbf723537f8835a2a91f44e8a8d7a3ac1dbfbcd))
* **orchestrator:** upload to object storage before dispatching background email notification ([594dc03](https://github.com/marwan779/laptop-recommender/commit/594dc032cb78f65280f94e04705deb3ef9093771))
* **scraper:** implement true multi-page pagination for ASUS via Odin Shop API ([85455ce](https://github.com/marwan779/laptop-recommender/commit/85455ce58ab3096d5a066b30f322354732fb19ce))
* **scraper:** import missing IObjectStorageService in deps.py ([9432f2f](https://github.com/marwan779/laptop-recommender/commit/9432f2ff2a282809cd1a0c3b4ef262b94efa584d))
* **scrapers:** resolve B.TECH Next.js RSC and Noon catalog ingestion with improved accessory filtering ([12687a7](https://github.com/marwan779/laptop-recommender/commit/12687a7feb166a9e3438d80b9bf635c4200dfa43))
* unify robust _is_standalone_accessory filtering across all store scrapers ([4a54139](https://github.com/marwan779/laptop-recommender/commit/4a54139eb35b085e88a86f435802bad3517d1828))
* Update store imports to app.core.normalizer and configure scraper-service Python interpreter ([3558708](https://github.com/marwan779/laptop-recommender/commit/3558708420cab7f42ef0a5cec599da78588bfe21))


### Performance Improvements

* **scraper:** optimize mutation testing speed and re-enable release-please main gate ([068edf4](https://github.com/marwan779/laptop-recommender/commit/068edf4b9e19d964bea8de94e6d01c612cd771f4))


### Documentation

* clarify 2B catalog uses Magento position/Most Selling sorting rather than chronological date ([7f505ce](https://github.com/marwan779/laptop-recommender/commit/7f505ce3afd57610a37e8a35f3c22c2a488cc138))
* **tasks:** add task specification for Amazon, Noon, and B.TECH Egypt store scrapers and add Tradeline scraping results ([a37c18b](https://github.com/marwan779/laptop-recommender/commit/a37c18bea05e69a52544ab0d3641ff9f8a288b9f))
