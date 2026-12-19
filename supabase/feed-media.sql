-- BTGM Community: videos and audio on the Feed (Dec 18, 2026).
-- Run once in the Supabase SQL editor (project btgm-members). It changes one setting on the private
-- "community" storage bucket and touches no member data.
-- Before: photos and PDFs only, 10 MB per file. After: photos and PDFs (still capped at 10 MB by the app),
-- plus videos (MP4, MOV, WebM) and audio (MP3, M4A, AAC, WAV) up to 50 MB each.
-- Undo: run the same update with file_size_limit 10485760 and the first five types only.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf',
      'video/mp4', 'video/quicktime', 'video/webm',
      'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav'
    ]
where id = 'community';

select id, file_size_limit, allowed_mime_types from storage.buckets where id = 'community';
