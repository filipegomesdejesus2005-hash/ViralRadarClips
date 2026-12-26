const TIKTOK_SINGLE_CHUNK_MAX_BYTES = 64 * 1024 * 1024; // 64 MB
const TIKTOK_MULTI_CHUNK_SIZE = 10 * 1024 * 1024; // 10 MB (entre 5 MB e 64 MB)

/**
 * Calcula chunk_size, total_chunk_count e os intervalos exatos de bytes segundo as regras da
 * TikTok Content Posting API v2:
 * - Vídeos <= 64 MB (inclusive < 5 MB): 1 único chunk com chunk_size = video_size e total_chunk_count = 1.
 * - Vídeos > 64 MB: chunk_size entre 5 MB e 64 MB (10 MB) e total_chunk_count = Math.floor(video_size / chunk_size),
 *   anexando os bytes restantes ao último chunk (nunca usar Math.ceil).
 *
 * @param {number} videoSize
 */
function computeTikTokChunkPlan(videoSize) {
  if (!Number.isFinite(videoSize) || videoSize <= 0 || !Number.isInteger(videoSize)) {
    throw new Error('Tamanho do arquivo de vídeo inválido para upload no TikTok.');
  }

  const isSingleChunk = videoSize <= TIKTOK_SINGLE_CHUNK_MAX_BYTES;
  const chunkSize = isSingleChunk ? videoSize : TIKTOK_MULTI_CHUNK_SIZE;
  const totalChunkCount = isSingleChunk ? 1 : Math.floor(videoSize / chunkSize);

  const chunks = [];
  for (let i = 0; i < totalChunkCount; i++) {
    const start = i * chunkSize;
    const isLast = i === totalChunkCount - 1;
    const end = isLast ? videoSize - 1 : start + chunkSize - 1;
    const size = end - start + 1;
    chunks.push({
      index: i,
      start,
      end,
      size,
      contentRange: `bytes ${start}-${end}/${videoSize}`
    });
  }

  return {
    videoSize,
    chunkSize,
    totalChunkCount,
    chunks
  };
}

module.exports = {
  TIKTOK_SINGLE_CHUNK_MAX_BYTES,
  TIKTOK_MULTI_CHUNK_SIZE,
  computeTikTokChunkPlan
};
