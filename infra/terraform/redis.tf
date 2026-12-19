resource "aws_elasticache_subnet_group" "redis" {
  name       = "${local.name_prefix}-redis-subnets"
  subnet_ids = aws_subnet.private_data[*].id
}

# ElastiCache Redis 7 replication group (private subnet, transit & at-rest encryption)
# Populate auth_token via AWS Secrets Manager or Terraform sensitive variable at apply time.
resource "aws_elasticache_replication_group" "redis" {
  replication_group_id       = "${local.name_prefix}-redis"
  description                = "Parqorbit ${var.environment} Redis for rate limiting, Socket.IO adapter, cache, and locks"
  engine                     = "redis"
  engine_version             = "7.1"
  node_type                  = var.redis_node_type
  num_cache_clusters         = var.redis_num_cache_clusters
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.redis.name
  security_group_ids         = [aws_security_group.redis.id]
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  automatic_failover_enabled = var.redis_num_cache_clusters > 1
  multi_az_enabled           = var.redis_num_cache_clusters > 1
  snapshot_retention_limit   = var.environment == "production" ? 5 : 1
  snapshot_window            = "19:00-20:00"
  maintenance_window         = "sun:22:30-sun:23:30"
}
