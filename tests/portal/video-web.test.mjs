// Testes da URL de reprodução de vídeo na web (correção pós-verificação final).
// O app grava vídeos em HEVC (hvc1) no Cloudinary e o Chrome não decodifica
// HEVC: o player ficava em 0:00 com "Não foi possível abrir a mídia". Na web o
// portal pede a variante H.264 (transformação `vc_h264`) do Cloudinary.
// Rodar:  TZ=America/Fortaleza node --test tests/portal/video-web.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPost, webVideoUrl, videoThumb } from '../../public/portal/js/api.js';

const CLOUD = 'https://res.cloudinary.com/pcja5a5l/video/upload/v1796847374/otcstoila34fqqspx2vb.mp4';
const CLOUD_H264 = 'https://res.cloudinary.com/pcja5a5l/video/upload/vc_h264/v1796847374/otcstoila34fqqspx2vb.mp4';

test('webVideoUrl: Cloudinary .mp4 ganha a transformação vc_h264 (caso real da matéria do Diadema)', () => {
  assert.equal(webVideoUrl(CLOUD), CLOUD_H264);
});

test('webVideoUrl: já com vc_h264 não duplica; com outra transformação, insere antes dela', () => {
  assert.equal(webVideoUrl(CLOUD_H264), CLOUD_H264);
  assert.equal(
    webVideoUrl('https://res.cloudinary.com/pcja5a5l/video/upload/so_1/v1796847374/otcstoila34fqqspx2vb.mp4'),
    'https://res.cloudinary.com/pcja5a5l/video/upload/vc_h264/so_1/v1796847374/otcstoila34fqqspx2vb.mp4',
  );
});

test('webVideoUrl: não-Cloudinary, não-.mp4 e query string passam intactos; vazio vira string vazia', () => {
  const externo = 'https://exemplo.com/video.mp4';
  assert.equal(webVideoUrl(externo), externo);
  const webm = 'https://res.cloudinary.com/pcja5a5l/video/upload/v1/abc.webm';
  assert.equal(webVideoUrl(webm), webm);
  assert.equal(webVideoUrl(CLOUD + '?x=1&y=2'), CLOUD_H264 + '?x=1&y=2');
  assert.equal(webVideoUrl(''), '');
  assert.equal(webVideoUrl(null), '');
  assert.equal(webVideoUrl(undefined), '');
});

test('toPost: video usa a variante H.264 e a capa continua sendo o quadro do vídeo original', () => {
  const p = toPost({ id: 'x', titulo: 'T', videoUrl: CLOUD });
  assert.equal(p.video, CLOUD_H264);
  assert.equal(p.cover, videoThumb(CLOUD));
  const externo = toPost({ id: 'y', titulo: 'T', videoUrl: 'https://exemplo.com/video.mp4' });
  assert.equal(externo.video, 'https://exemplo.com/video.mp4');
  assert.equal(toPost({ id: 'z', titulo: 'T' }).video, '');
});
