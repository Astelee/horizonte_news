import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../config/app_colors.dart';
import '../../../models/content_block.dart';
import '../../../models/post_model.dart';
import '../../../services/cloudinary_upload_service.dart';
import '../../../utils/text_case.dart';
import 'news_image_crop_screen.dart';
import 'video_frame_editor.dart';

/// Editor dos blocos da matéria. Guarda o próprio estado: digitar não
/// reconstrói a tela inteira. Leia [BlocksEditorState.blocks] ao salvar.
class BlocksEditor extends StatefulWidget {
  final List<ContentBlock> initial;
  final PostMusic? initialMusic;
  const BlocksEditor(
      {super.key, this.initial = const [], this.initialMusic});

  @override
  State<BlocksEditor> createState() => BlocksEditorState();
}

class _Item {
  ContentBlock block;
  final TextEditingController? text;
  File? file; // mantido para tentar de novo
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
  // Matéria nova já abre com o campo da legenda.
  late final List<_Item> _items = widget.initial.isEmpty
      ? [_Item(ContentBlock(id: _newId(), type: BlockType.text))]
      : widget.initial.map(_Item.new).toList();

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
              videoFile: item.file!,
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

  @override
  void dispose() {
    for (final i in _items) {
      i.text?.dispose();
    }
    super.dispose();
  }

  String _newId() => '${DateTime.now().microsecondsSinceEpoch}';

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
    setState(() => _items.add(item));
    if (file != null) await _upload(item);
  }

  Future<void> _replace(_Item item) async {
    if (item.uploading) return;
    final file = await _pick(item.block.type);
    if (file == null || !mounted) return;
    item.file = file;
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

  void _case(TextEditingController c, TextCaseMode mode) {
    if (c.text.isEmpty) return;
    final s = c.selection;
    final has = s.isValid && !s.isCollapsed;
    final out = TextCase.apply(
        c.text, has ? s.start : 0, has ? s.end : c.text.length, mode);
    c.value = TextEditingValue(
        text: out, selection: TextSelection.collapsed(offset: out.length));
  }

  void _wrap(TextEditingController c, String tag) {
    final s = c.selection;
    if (!s.isValid || s.isCollapsed) return;
    final out = c.text.replaceRange(
        s.start, s.end, '<$tag>${s.textInside(c.text)}</$tag>');
    c.value = TextEditingValue(
        text: out, selection: TextSelection.collapsed(offset: out.length));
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
          _tool('MAIÚSC.', () => _case(c, TextCaseMode.upper)),
          _tool('minúsc.', () => _case(c, TextCaseMode.lower)),
          _tool('Frase', () => _case(c, TextCaseMode.sentence)),
        ]),
        TextField(
          controller: c,
          minLines: 4,
          maxLines: 12,
          style: const TextStyle(color: Colors.white),
          decoration: const InputDecoration(hintText: 'Escreva a legenda da matéria'),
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
      if (item.block.type == BlockType.video && item.file != null)
        _tool('Ajustar enquadramento', () => _frame(item)),
      _tool('Substituir', () => _replace(item)),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    const names = {
      BlockType.text: 'Legenda',
      BlockType.photo: 'Foto',
      BlockType.video: 'Vídeo',
    };
    return Column(children: [
      for (var i = 0; i < _items.length; i++)
        Card(
          key: ValueKey(_items[i].block.id),
          color: const Color(0xFF141414),
          child: Padding(
            padding: const EdgeInsets.all(8),
            child: Column(children: [
              Row(children: [
                Expanded(
                    child: Text(names[_items[i].block.type]!,
                        style: const TextStyle(
                            color: AppColors.primaryOrange,
                            fontWeight: FontWeight.w800))),
                IconButton(
                    onPressed: () => _move(i, -1),
                    icon: const Icon(Icons.arrow_upward, color: Colors.white70)),
                IconButton(
                    onPressed: () => _move(i, 1),
                    icon:
                        const Icon(Icons.arrow_downward, color: Colors.white70)),
                IconButton(
                    onPressed: () => _remove(_items[i]),
                    icon:
                        const Icon(Icons.delete_outline, color: Colors.white70)),
              ]),
              _body(_items[i]),
            ]),
          ),
        ),
      if (_sendingMusic)
        const LinearProgressIndicator()
      else
        ListTile(
          leading:
              const Icon(Icons.music_note, color: AppColors.primaryOrange),
          title: Text(music?.name ?? 'Adicionar música (conteúdo autorizado)',
              style: const TextStyle(color: Colors.white)),
          onTap: _pickMusic,
          trailing: music == null
              ? null
              : IconButton(
                  onPressed: () => setState(() => music = null),
                  icon: const Icon(Icons.close, color: Colors.white70)),
        ),
      Wrap(spacing: 8, children: [
        for (final t in BlockType.values)
          OutlinedButton.icon(
              onPressed: () => _add(t),
              icon: const Icon(Icons.add),
              label: Text(names[t]!)),
      ]),
    ]);
  }
}