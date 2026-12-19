import 'dart:io';
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../config/app_colors.dart';
import '../../../models/content_block.dart';
import '../../../models/post_model.dart';
import '../../../services/cloudinary_upload_service.dart';
import '../../../utils/case_context_menu.dart';
import '../../../utils/cover_helper.dart';
import 'news_image_crop_screen.dart';
import 'video_frame_editor.dart';

/// Editor dos blocos da matéria. Guarda o próprio estado: digitar não
/// reconstrói a tela inteira. Leia [BlocksEditorState.blocks] ao salvar.
class BlocksEditor extends StatefulWidget {
  final List<ContentBlock> initial;
  final PostMusic? initialMusic;

  /// Proporção da capa (foto) já salva, para a matéria que está sendo editada.
  final double? initialCoverRatio;

  /// Manchete: o botão "Aa" também age nela quando ela está selecionada.
  final TextEditingController? titleController;
  final FocusNode? titleFocusNode;
  const BlocksEditor({
    super.key,
    this.initial = const [],
    this.initialMusic,
    this.initialCoverRatio,
    this.titleController,
    this.titleFocusNode,
  });

  @override
  State<BlocksEditor> createState() => BlocksEditorState();
}

class _Item {
  ContentBlock block;
  final TextEditingController? text;
  File? file; // mantido para tentar de novo
  Uint8List? original; // foto original (antes do recorte), p/ reajustar
  double? ratio; // proporção escolhida no recorte (foto)
  bool uploading = false;
  bool failed = false;

  _Item(this.block)
      : text = block.type == BlockType.text
            ? TextEditingController(text: block.text)
            : null;
}

class BlocksEditorState extends State<BlocksEditor> {
  final _picker = ImagePicker();
  final _cloud = CloudinaryUploadService();
  late final List<_Item> _items = _initialItems();
  late final _Item _caption =
      _items.firstWhere((i) => i.block.type == BlockType.text);

  List<_Item> _initialItems() {
    final list = widget.initial.map(_Item.new).toList();
    for (final i in list) {
      if (i.block.id == 'capa') i.ratio = widget.initialCoverRatio;
    }
    if (!list.any((i) => i.block.type == BlockType.text)) {
      list.insert(0, _Item(ContentBlock(id: 'legenda', type: BlockType.text)));
    }
    return list;
  }

  late PostMusic? music = widget.initialMusic;
  bool _sendingMusic = false;

  bool get hasPending =>
      _sendingMusic || _items.any((i) => i.uploading || i.failed);

  Future<void> _pickMusic() async {
    final r = await FilePicker.platform.pickFiles(type: FileType.audio);
    final picked = r?.files.single;
    if (picked?.path == null || !mounted) return;
    setState(() => _sendingMusic = true);
    try {
      // O Cloudinary recebe áudio pelo mesmo endpoint de vídeo.
      final url = await _cloud.uploadVideo(File(picked!.path!));
      music = PostMusic(url: url, name: picked.name);
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content: Text('Falha ao enviar a música. Tente novamente.')));
      }
    }
    if (mounted) setState(() => _sendingMusic = false);
  }

  Future<void> _frame(_Item item) async {
    final config = await Navigator.of(context).push<VideoFrameConfig>(
      MaterialPageRoute(
          builder: (_) => VideoFrameEditor(
              videoFile: item.file,
              videoUrl: item.file == null ? item.block.url : null,
              initialConfig: VideoFrameConfig.fromMap(item.block.frame)),
          fullscreenDialog: true),
    );
    if (config != null) {
      item.block = item.block.copyWith(frame: config.toMap());
    }
  }

  List<ContentBlock> get blocks => _items
      .map((i) => i.text == null
          ? i.block
          : i.block.copyWith(text: i.text!.text.trim()))
      .where((b) => b.type == BlockType.text
          ? b.text.isNotEmpty
          : b.url.isNotEmpty)
      .toList();

  /// Capa automática: a primeira foto/vídeo da lista.
  /// Foto → vira `capaUrl` e sai dos blocos. Vídeo → fica como primeiro
  /// bloco e `capaUrl` recebe um quadro dele (para os cards).
  ({String thumbnailUrl, double? coverRatio, List<ContentBlock> blocks})
      compose() {
    final all = blocks;
    final idx = all.indexWhere((b) => b.type != BlockType.text);
    if (idx < 0) return (thumbnailUrl: '', coverRatio: null, blocks: all);
    final first = all[idx];
    final rest = [...all]..removeAt(idx);
    if (first.type == BlockType.photo) {
      double? ratio;
      for (final i in _items) {
        if (i.block.id == first.id) ratio = i.ratio;
      }
      return (thumbnailUrl: first.url, coverRatio: ratio, blocks: rest);
    }
    return (
      thumbnailUrl: videoPosterUrl(first.url),
      coverRatio: null,
      blocks: [first, ...rest],
    );
  }

  @override
  void dispose() {
    for (final i in _items) {
      i.text?.dispose();
    }
    super.dispose();
  }

  String _newId() => '${DateTime.now().microsecondsSinceEpoch}';

  Uint8List? _pickedOriginal;
  double? _pickedRatio;

  Future<File?> _pick(BlockType type) async {
    if (type == BlockType.video) {
      final v = await _picker.pickVideo(source: ImageSource.gallery);
      return v == null ? null : File(v.path);
    }
    final p = await _picker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
        maxWidth: 1920,
        maxHeight: 1920);
    if (p == null) return null;
    final bytes = await p.readAsBytes();
    if (!mounted) return null;
    final crop = await Navigator.of(context).push<NewsCropResult>(
      MaterialPageRoute(
          builder: (_) => NewsImageCropScreen(imageBytes: bytes),
          fullscreenDialog: true),
    );
    if (crop == null) return null;
    _pickedOriginal = bytes;
    _pickedRatio = crop.aspectRatio;
    return File('${Directory.systemTemp.path}/block_${_newId()}.png')
        .writeAsBytes(crop.bytes, flush: true);
  }

  Future<void> _add(BlockType type) async {
    File? file;
    if (type != BlockType.text) {
      file = await _pick(type);
      if (file == null || !mounted) return;
    }
    final item = _Item(ContentBlock(id: _newId(), type: type))..file = file;
    if (type == BlockType.photo) {
      item.original = _pickedOriginal;
      item.ratio = _pickedRatio;
    }
    setState(() => _items.add(item));
    if (file != null) await _upload(item);
  }

  Future<void> _replace(_Item item) async {
    if (item.uploading) return;
    final file = await _pick(item.block.type);
    if (file == null || !mounted) return;
    item.file = file;
    if (item.block.type == BlockType.photo) {
      item.original = _pickedOriginal;
      item.ratio = _pickedRatio;
    }
    await _upload(item);
  }

  /// Reabre o recorte de uma foto já escolhida (ou já salva na matéria).
  Future<void> _recrop(_Item item) async {
    if (item.uploading) return;
    var bytes = item.original;
    if (bytes == null) {
      try {
        final client = HttpClient();
        final req = await client.getUrl(Uri.parse(item.block.url));
        final res = await req.close();
        bytes = await consolidateHttpClientResponseBytes(res);
        client.close();
      } catch (_) {
        bytes = null;
      }
    }
    if (bytes == null || !mounted) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content: Text('Não foi possível carregar a foto. Tente novamente.')));
      }
      return;
    }
    final crop = await Navigator.of(context).push<NewsCropResult>(
      MaterialPageRoute(
          builder: (_) => NewsImageCropScreen(imageBytes: bytes!),
          fullscreenDialog: true),
    );
    if (crop == null || !mounted) return;
    item.original = bytes;
    item.ratio = crop.aspectRatio;
    item.file = await File(
            '${Directory.systemTemp.path}/block_${_newId()}.png')
        .writeAsBytes(crop.bytes, flush: true);
    await _upload(item);
  }

  Future<void> _upload(_Item item) async {
    final file = item.file;
    if (file == null || item.uploading) return;
    setState(() {
      item.uploading = true;
      item.failed = false;
    });
    try {
      final url = item.block.type == BlockType.video
          ? await _cloud.uploadVideo(file)
          : await _cloud.uploadImage(file);
      item.block = item.block.copyWith(url: url);
    } catch (_) {
      item.failed = true;
    }
    if (mounted) setState(() => item.uploading = false);
  }

  void _move(int i, int delta) {
    final to = i + delta;
    if (to < 0 || to >= _items.length) return;
    setState(() => _items.insert(to, _items.removeAt(i)));
  }

  void _remove(_Item item) {
    setState(() => _items.remove(item));
    // Descarta só depois que o campo sair da árvore.
    WidgetsBinding.instance
        .addPostFrameCallback((_) => item.text?.dispose());
  }

  void _wrap(TextEditingController c, String tag) {
    final s = c.selection;
    if (!s.isValid || s.isCollapsed) return;
    final out = c.text.replaceRange(
        s.start, s.end, '<$tag>${s.textInside(c.text)}</$tag>');
    c.value = TextEditingValue(
        text: out, selection: TextSelection.collapsed(offset: out.length));
  }

  /// "Aa": age só no trecho selecionado — na manchete ou neste texto.
  void _caseButton(TextEditingController c) {
    final t = widget.titleController;
    final tSel = t?.selection;
    final titleSelected = t != null &&
        tSel != null &&
        tSel.isValid &&
        !tSel.isCollapsed &&
        ((widget.titleFocusNode?.hasFocus ?? false) ||
            c.selection.isCollapsed);
    final TextEditingController target = (titleSelected ? t : c)!;
    final next = cycleCaseValue(target.value);
    if (next == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Selecione um trecho do texto primeiro.')));
      return;
    }
    target.value = next;
  }

  Widget _tool(String label, VoidCallback onTap) =>
      TextButton(onPressed: onTap, child: Text(label));

  Widget _body(_Item item) {
    final c = item.text;
    if (c != null) {
      return Column(children: [
        Wrap(children: [
          _tool('Negrito', () => _wrap(c, 'b')),
          _tool('Destacar', () => _wrap(c, 'mark')),
          _tool('Aa', () => _caseButton(c)),
        ]),
        TextField(
          controller: c,
          contextMenuBuilder: caseContextMenuBuilder,
          minLines: 5,
          maxLines: null,
          style: const TextStyle(color: Colors.white),
          decoration: InputDecoration(
            hintText: identical(item, _caption)
                ? 'Escreva a legenda da matéria'
                : 'Escreva o texto',
            hintStyle: const TextStyle(color: Colors.white38),
            filled: true,
            fillColor: const Color(0xFF0D0D0D),
            contentPadding: const EdgeInsets.all(16),
            enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: const BorderSide(color: Colors.white12)),
            focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide:
                    const BorderSide(color: AppColors.primaryOrange)),
          ),
        ),
      ]);
    }
    if (item.uploading) return const LinearProgressIndicator();
    if (item.failed) return _tool('Falhou. Tentar novamente', () => _upload(item));
    return Column(children: [
      if (item.block.type == BlockType.photo)
        Image.network(item.block.url,
            height: 160, cacheHeight: 480, fit: BoxFit.contain)
      else
        const Icon(Icons.movie_rounded, color: Colors.white54, size: 48),
      if (item.block.type == BlockType.photo && item.block.url.isNotEmpty)
        _tool('Ajustar proporção', () => _recrop(item)),
      if (item.block.type == BlockType.video)
        SwitchListTile(
          title: Text(
              item.block.originalAudio
                  ? 'Manter áudio original'
                  : 'Somente a música da matéria',
              style: const TextStyle(color: Colors.white)),
          value: item.block.originalAudio,
          activeColor: AppColors.primaryOrange,
          onChanged: (v) => setState(
              () => item.block = item.block.copyWith(originalAudio: v)),
        ),
      if (item.block.type == BlockType.video && item.block.url.isNotEmpty)
        _tool('Ajustar proporção', () => _frame(item)),
      _tool('Substituir', () => _replace(item)),
    ]);
  }

  static const _photoColor = Color(0xFF2F80ED);
  static const _videoColor = Color(0xFF8E5CF7);
  static const _musicColor = Color(0xFF1FA971);

  Widget _action(
          String label, IconData icon, Color color, VoidCallback onTap) =>
      Padding(
        padding: const EdgeInsets.only(top: 10),
        child: FilledButton.icon(
          onPressed: onTap,
          icon: Icon(icon),
          label: Text(label,
              maxLines: 1, overflow: TextOverflow.ellipsis),
          style: FilledButton.styleFrom(
            backgroundColor: color,
            foregroundColor: Colors.white,
            minimumSize: const Size.fromHeight(52),
            shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14)),
          ),
        ),
      );

  Widget _card(int i) {
    final item = _items[i];
    // A legenda é um campo fixo, sem cabeçalho nem botões de mover.
    if (identical(item, _caption)) {
      return KeyedSubtree(key: ValueKey(item.block.id), child: _body(item));
    }
    final type = item.block.type;
    final color = type == BlockType.photo
        ? _photoColor
        : type == BlockType.video
            ? _videoColor
            : AppColors.primaryOrange;
    final isCover = type != BlockType.text &&
        identical(
            item, _items.firstWhere((i) => i.block.type != BlockType.text));
    final base = type == BlockType.photo
        ? 'Foto'
        : type == BlockType.video
            ? 'Vídeo'
            : 'Texto extra';
    final name = isCover ? '$base  •  CAPA' : base;
    return Card(
      key: ValueKey(item.block.id),
      color: const Color(0xFF141414),
      margin: const EdgeInsets.only(top: 10),
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: color)),
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Column(children: [
          Row(children: [
            Expanded(
                child: Text(name,
                    style: TextStyle(
                        color: color, fontWeight: FontWeight.w800))),
            IconButton(
                tooltip: 'Subir',
                onPressed: () => _move(i, -1),
                icon: const Icon(Icons.arrow_upward, color: Colors.white70)),
            IconButton(
                tooltip: 'Descer',
                onPressed: () => _move(i, 1),
                icon:
                    const Icon(Icons.arrow_downward, color: Colors.white70)),
            IconButton(
                tooltip: 'Excluir',
                onPressed: () => _remove(item),
                icon:
                    const Icon(Icons.delete_outline, color: Colors.white70)),
          ]),
          _body(item),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < _items.length; i++) _card(i),
          const SizedBox(height: 6),
          const Padding(
            padding: EdgeInsets.only(top: 4),
            child: Text(
                'A primeira foto ou vídeo da lista vira a capa. Use as setas para mudar a ordem.',
                style: TextStyle(color: Colors.white54, fontSize: 12)),
          ),
          _action('Adicionar texto', Icons.notes_rounded,
              AppColors.primaryOrange, () => _add(BlockType.text)),
          _action('Adicionar foto', Icons.add_photo_alternate_rounded,
              _photoColor, () => _add(BlockType.photo)),
          _action('Adicionar vídeo', Icons.video_call_rounded, _videoColor,
              () => _add(BlockType.video)),
          if (_sendingMusic) ...[
            const SizedBox(height: 14),
            const LinearProgressIndicator(color: _musicColor),
            const Text('Enviando música...',
                style: TextStyle(color: Colors.white70)),
          ] else
            _action(
                music == null
                    ? 'Adicionar música de fundo'
                    : 'Trocar música: ${music!.name}',
                Icons.library_music_rounded,
                _musicColor,
                _pickMusic),
          if (music != null && !_sendingMusic)
            TextButton.icon(
                onPressed: () => setState(() => music = null),
                icon: const Icon(Icons.close, color: Colors.redAccent),
                label: const Text('Remover música',
                    style: TextStyle(color: Colors.redAccent))),
        ]);
  }
}