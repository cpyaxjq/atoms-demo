use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::SqlitePool;
use std::path::Path;
use std::str::FromStr;

pub async fn init_pool(database_url: &str) -> anyhow::Result<SqlitePool> {
    // Ensure data directory exists for sqlite file
    if database_url.starts_with("sqlite://") {
        let path = &database_url["sqlite://".len()..];
        let path = path.strip_prefix("./").unwrap_or(path);
        if let Some(parent) = Path::new(path).parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent).ok();
            }
        }
    }

    let opts = SqliteConnectOptions::from_str(database_url)?
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal);

    let pool = SqlitePoolOptions::new()
        .max_connections(10)
        .connect_with(opts)
        .await?;

    // Run migrations
    let migration_sql = include_str!("../migrations/001_init.sql");
    sqlx::query(migration_sql).execute(&pool).await?;

    tracing::info!("Database initialized: {}", database_url);
    Ok(pool)
}

pub async fn run_migrations(pool: &SqlitePool) -> anyhow::Result<()> {
    let migration_sql = include_str!("../migrations/001_init.sql");
    sqlx::query(migration_sql).execute(pool).await?;
    Ok(())
}
