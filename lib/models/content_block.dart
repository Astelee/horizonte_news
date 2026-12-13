/// Blocos de uma matéria (campo `blocos` em noticias/{id}), lidos pelo
/// app e pelo portal. Matérias antigas não têm o campo.
enum BlockType { text, photo, video }

const _typeNames = {
  BlockType.text: 'texto',
  BlockType.photo: 'foto',
  BlockType.video: 'video',
};

class ContentBlock {
  final String id;
  final BlockType type;
  final String text;
  final String url;

  /// Só para vídeo: true = som original; false = mudo, com a música.
  final bool originalAudio;

  /// Só para vídeo: mapa do VideoFrameConfig (enquadramento).
  final Map<String, dynamic>? frame;

  const ContentBlock({
    required this.id,
    required this.type,
    this.text = '',
    this.url = '',
    this.originalAudio = true,
    this.frame,
  });

  ContentBlock copyWith({
    String? text,
    String? url,
    bool? originalAudio,
    Map<String, dynamic>? frame,
  }) =>
      ContentBlock(
        id: id,
        type: type,
        text: text ?? this.text,
        url: url ?? this.url,
        originalAudio: originalAudio ?? this.originalAudio,
        frame: frame ?? this.frame,
      );

  Map<String, dynamic> toMap() => {
        'id': id,
        'tipo': _typeNames[type],
        if (type == BlockType.text) 'texto': text,
        if (type != BlockType.text) 'url': url,
        if (type == BlockType.video) 'audioOriginal': originalAudio,
        if (type == BlockType.video && frame != null) 'enquadramento': frame,
      };

  /// Ignora itens inválidos ou de tipo desconhecido.
  static List<ContentBlock> listFrom(dynamic raw) {
    if (raw is! List) return const [];
    final out = <ContentBlock>[];
    for (final item in raw.whereType<Map>()) {
      for (final entry in _typeNames.entries) {
        if (entry.value != item['tipo']) continue;
        out.add(ContentBlock(
          id: '${item['id'] ?? out.length}',
          type: entry.key,
          text: '${item['texto'] ?? ''}',
          url: '${item['url'] ?? ''}',
          originalAudio: item['audioOriginal'] != false,
          frame: item['enquadramento'] is Map
              ? Map<String, dynamic>.from(item['enquadramento'] as Map)
              : null,
        ));
      }
    }
    return out;
  }
}

class PostMusic {
  final String url;
  final String name;
  const PostMusic({required this.url, this.name = ''});

  Map<String, dynamic> toMap() => {'url': url, 'nome': name};

  static PostMusic? from(dynamic raw) {
    if (raw is! Map || '${raw['url'] ?? ''}'.isEmpty) return null;
    return PostMusic(url: '${raw['url']}', name: '${raw['nome'] ?? ''}');
  }
}