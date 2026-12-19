/// Capa automática: a primeira foto ou vídeo da matéria vira a capa.
/// Quando a capa é um vídeo, `capaUrl` guarda um quadro dele (imagem)
/// para os cards da home e das listas.

/// true quando [url] é um quadro gerado a partir de um vídeo.
bool isVideoPoster(String url) => url.contains('/video/upload/');

/// Quadro (imagem JPG) do início de um vídeo do Cloudinary.
/// Retorna '' se a URL não for de vídeo do Cloudinary.
String videoPosterUrl(String videoUrl) {
  const marker = '/video/upload/';
  if (!videoUrl.contains(marker)) return '';
  var u = videoUrl.replaceFirst(marker, '${marker}so_0,f_jpg,q_auto,w_1280/');
  final dot = u.lastIndexOf('.');
  final slash = u.lastIndexOf('/');
  if (dot > slash) u = u.substring(0, dot);
  return '$u.jpg';
}