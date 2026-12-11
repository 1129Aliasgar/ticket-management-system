export const RATE_LIMIT_SCRIPT = `
  local counterKey = KEYS[1]
  local blockKey = KEYS[2]

  local ttl = tonumber(ARGV[1])
  local limit = tonumber(ARGV[2])
  local blockDuration = tonumber(ARGV[3])

  local blockTtl = redis.call('PTTL', blockKey)

  if blockTtl > 0 then
    local hits = tonumber(redis.call('GET', blockKey))
    return { hits, 0, 1, blockTtl }
  end

  local hits = redis.call('INCR', counterKey)

  if hits == 1 then
    redis.call('PEXPIRE', counterKey, ttl)
  end

  local remainingTtl = redis.call('PTTL', counterKey)

  if hits > limit then
    if blockDuration > 0 then
      redis.call(
        'SET',
        blockKey,
        hits,
        'PX',
        blockDuration
      )

      redis.call('DEL', counterKey)

      return { hits, 0, 1, blockDuration }
    end

    return { hits, remainingTtl, 1, remainingTtl }
  end

  return { hits, remainingTtl, 0, 0 }
`;
