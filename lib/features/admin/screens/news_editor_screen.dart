import 'dart:io';
import 'dart:ui';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/gestures.dart';
import 'package:cloud_firestore/cloud_firestore.dart' show FirebaseFirestore;
import 'package:font_awesome_flutter/font_awesome_flutter.dart';
import 'package:image_picker/image_picker.dart';
import '../../../config/app_colors.dart';
import '../../../models/category_model.dart';
import '../../../models/post_model.dart';
import '../../../services/cloudinary_upload_service.dart';
import '../services/admin_news_service.dart';
import '../services/push_notification_service.dart';
import '../../../utils/plain_text_html_converter.dart';
import '../widgets/news_image_crop_screen.dart';
import '../widgets/blocks_editor.dart';
import '../../../widgets/post_blocks_view.dart';
import '../../../models/content_block.dart';
import '../../../widgets/app_messenger.dart';

/// Formulário de criação/edição de notícia, usado pela aba NOTÍCIAS
/// do painel ADM. Cobre: título, resumo, conteúdo, categoria, capa,
/// galeria de imagens, vídeo, e os três estados de publicação
/// (rascunho, publicada, despublicada).
///
/// ATENÇÃO: este arquivo é puramente visual/estrutural. Todo o fluxo de
/// salvar, publicar e disparar a notificação push continua idêntico —
/// _buildPost, _save, createNews/updateNews e o tratamento de
/// PushNotificationResult não foram alterados. O que mudou foi a
/// apresentação: seções mais claras, contadores de caracteres, seletor
/// de categoria visual (reaproveitando exatamente as categorias já
/// usadas em CategoryBar), galeria de imagens com interface própria,
/// selo de status, preview da matéria e estados de erro/carregamento
/// padronizados — sempre em cima da mesma lógica de dados e dos mesmos
/// serviços (Cloudinary, AdminNewsService, PushNotificationService,
/// PlainTextHtmlConverter, VideoFrameEditor, AppMessenger).
class NewsEditorScreen extends StatefulWidget {
  final AdminNewsService newsService;
  final PostModel? existingPost;

  const NewsEditorScreen({
    required this.newsService,
    this.existingPost,
    Key? key,
  }) : super(key: key);

  @override
  State<NewsEditorScreen> createState() => _NewsEditorScreenState();
}

/// Categoria disponível para seleção no editor. Mantém exatamente os
/// mesmos rótulos, ícones e cores já usados em [CategoryBar] (a barra
/// de categorias da Home), para que a categoria escolhida aqui seja a
/// mesma categoria que o usuário final vê filtrada no app.
class _EditorCategoryOption {
  final String label;
  final IconData icon;
  final Color color;
  const _EditorCategoryOption(this.label, this.icon, this.color);
}

const List<_EditorCategoryOption> _kEditorCategories = [
  _EditorCategoryOption(
      'Horizonte', FontAwesomeIcons.buildingColumns, Color(0xFFFF6B00)),
  _EditorCategoryOption('Pacajus', FontAwesomeIcons.tree, Color(0xFF43A047)),
  _EditorCategoryOption(
      'Itaitinga', FontAwesomeIcons.water, Color(0xFF1E88E5)),
  _EditorCategoryOption(
      'Chorozinho', FontAwesomeIcons.wheatAwn, Color(0xFFFFB300)),
  _EditorCategoryOption(
      'Ceará', FontAwesomeIcons.mapLocationDot, Color(0xFF00ACC1)),
  _EditorCategoryOption('Brasil', FontAwesomeIcons.flag, Color(0xFF43A047)),
  _EditorCategoryOption(
      'Mundo', FontAwesomeIcons.earthAmericas, Color(0xFF5C6BC0)),
  _EditorCategoryOption('Esportes', FontAwesomeIcons.futbol, Color(0xFF26C6DA)),
  _EditorCategoryOption('Saúde', FontAwesomeIcons.heartPulse, Color(0xFFEF5350)),
  _EditorCategoryOption(
      'Entretenimento', FontAwesomeIcons.film, Color(0xFFAB47BC)),
];

/// Limite recomendado (não bloqueante) de caracteres do resumo. O
/// título não tem limite nenhum.
const int _kSummarySoftLimit = 180;

class _NewsEditorScreenState extends State<NewsEditorScreen>
    with TickerProviderStateMixin {
  final _cloudinary = CloudinaryUploadService();
  final _picker = ImagePicker();

  late final TextEditingController _titleCtrl;
  late final TextEditingController _summaryCtrl;
  final _blocksKey = GlobalKey<BlocksEditorState>();
  late final TextEditingController _categoryCtrl;

  String _coverUrl = '';
  double? _coverAspectRatio; // proporção definida no recorte da capa
  bool _customCategory = false; // "Outra categoria" selecionada
  bool _coverLoadError = false;
  bool _uploadingCover = false;
  bool _saving = false;

  // Controles do portal (site): destaque no carrossel e conteúdo patrocinado.
  // São gravados à parte (não passam pelo PostModel) para que outras telas
  // que regravam a notícia nunca apaguem esses campos.
  bool _portalFeatured = false;
  bool _portalSponsored = false;
  bool _portalFlagsLoaded = false;
  final TextEditingController _sponsorCtrl = TextEditingController();

  // Rótulo do estado de salvamento em andamento, exibido na tela de
  // loading (ex.: "Publicando...", "Enviando notificação..."). Não
  // altera nenhuma lógica — é só o texto mostrado durante _save().
  String _savingLabel = 'Salvando notícia...';

  // Status "de trabalho" mostrado no selo do topo: por padrão segue o
  // status do post existente (ou rascunho, para um post novo). Os
  // botões de publicar/rascunho continuam sendo quem decide de fato o
  // PostStatus gravado — este campo é só para o selo visual reagir
  // imediatamente ao que o usuário está prestes a fazer.
  late PostStatus _displayStatus;

  bool get _isEditing => widget.existingPost != null;

  final FocusNode _titleFocusNode = FocusNode();
  final FocusNode _summaryFocusNode = FocusNode();

  late final AnimationController _glowCtrl;
  late final Animation<double> _glowAnim;

  @override
  void initState() {
    super.initState();
    final post = widget.existingPost;
    _titleCtrl = TextEditingController(text: post?.title ?? '');
    _summaryCtrl = TextEditingController(text: post?.summary ?? '');
    _categoryCtrl = TextEditingController(
      text: post != null && post.categories.isNotEmpty
          ? post.categories.first.name
          : '',
    );
    _coverUrl = post?.thumbnailUrl ?? '';
    _coverAspectRatio = post?.coverAspectRatio;
    final initialCategory = _categoryCtrl.text.trim();
    _customCategory = initialCategory.isNotEmpty &&
        !_kEditorCategories
            .any((c) => c.label.toLowerCase() == initialCategory.toLowerCase());
    _displayStatus = post?.status ?? PostStatus.draft;
    _loadPortalFlags();

    // Os contadores (título, resumo e palavras do conteúdo) se atualizam
    // sozinhos, cada um escutando o seu controller. Antes, um setState
    // aqui reconstruía a tela inteira a cada toque/seleção — e é isso
    // que travava ao voltar do app minimizado.

    _glowCtrl = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    );

    _glowAnim = Tween<double>(begin: 0.5, end: 1.0).animate(
      CurvedAnimation(parent: _glowCtrl, curve: Curves.easeInOut),
    );
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _summaryCtrl.dispose();
    _categoryCtrl.dispose();
    _sponsorCtrl.dispose();
    _titleFocusNode.dispose();
    _summaryFocusNode.dispose();
    _glowCtrl.dispose();
    super.dispose();
  }

  // ── Portal: destaque e patrocínio ───────────────────────────────────────
  Future<void> _loadPortalFlags() async {
    final id = widget.existingPost?.id;
    if (id == null || id.isEmpty) {
      _portalFlagsLoaded = true; // notícia nova: nada para carregar
      return;
    }
    try {
      final snap =
          await FirebaseFirestore.instance.collection('noticias').doc(id).get();
      final data = snap.data();
      if (!mounted) return;
      setState(() {
        _portalFeatured = data?['destaque'] == true;
        _portalSponsored = data?['patrocinado'] == true;
        _sponsorCtrl.text = (data?['patrocinador'] as String?) ?? '';
        _portalFlagsLoaded = true;
      });
    } catch (_) {
      // Sem conexão: não grava os controles do portal neste salvamento,
      // para não apagar o que já estava definido.
    }
  }

  Future<void> _savePortalFlags(String? id) async {
    if (id == null || id.isEmpty || !_portalFlagsLoaded) return;
    try {
      await FirebaseFirestore.instance.collection('noticias').doc(id).update({
        'destaque': _portalFeatured,
        'patrocinado': _portalSponsored,
        'patrocinador': _portalSponsored ? _sponsorCtrl.text.trim() : '',
      });
    } catch (_) {
      if (mounted) {
        AppMessenger.warning(
            'Notícia salva, mas não foi possível atualizar destaque/patrocínio do portal.');
      }
    }
  }

  /// Matéria antiga vira blocos na mesma ordem em que era exibida.
  List<ContentBlock> _initialBlocks() {
    final p = widget.existingPost;
    if (p == null) return const [];
    if (p.blocks.isNotEmpty) return p.blocks;
    return [
      if ((p.videoUrl ?? '').isNotEmpty)
        ContentBlock(
            id: 'v',
            type: BlockType.video,
            url: p.videoUrl!,
            frame: p.videoFrameConfig.toMap()),
      if (p.content.isNotEmpty)
        ContentBlock(id: 't', type: BlockType.text, text: p.content),
      for (var i = 0; i < p.gallery.length; i++)
        ContentBlock(id: 'g$i', type: BlockType.photo, url: p.gallery[i]),
    ];
  }

  // ── Lógica de dados: idêntica à versão anterior ─────────────────────────
  PostModel _buildPost(PostStatus status) {
    final categories = _categoryCtrl.text.trim().isEmpty
        ? <CategoryModel>[]
        : [CategoryModel.fromString(_categoryCtrl.text.trim())];

    final editor = _blocksKey.currentState;
    final blocks = editor?.blocks ?? _initialBlocks();
    final videos = blocks.where((b) => b.type == BlockType.video).toList();

    return PostModel(
      id: widget.existingPost?.id ?? '',
      title: _titleCtrl.text.trim(),
      summary: _summaryCtrl.text.trim(),
      // conteudo/galeria/videoUrl seguem preenchidos para versões antigas.
      content: blocks
          .where((b) => b.type == BlockType.text)
          .map((b) => PlainTextHtmlConverter.ensureHtml(b.text))
          .join(),
      blocks: blocks,
      music: editor?.music,
      thumbnailUrl: _coverUrl,
      coverAspectRatio: _coverUrl.isEmpty ? null : _coverAspectRatio,
      gallery: [
        for (final b in blocks)
          if (b.type == BlockType.photo) b.url
      ],
      videoUrl: videos.isEmpty ? null : videos.first.url,
      videoFrameConfig:
          VideoFrameConfig.fromMap(videos.isEmpty ? null : videos.first.frame),
      categories: categories,
      publishedAt: widget.existingPost?.publishedAt ?? DateTime.now(),
      status: status,
      authorUid: widget.existingPost?.authorUid,
      authorName: widget.existingPost?.authorName,
    );
  }

  /// Escolhe uma foto, abre o recorte e devolve o arquivo já recortado
  /// (temporário) junto da proporção escolhida. Null se cancelar.
  Future<({File file, double ratio})?> _pickAndCropImage() async {
    final picked =
        await _picker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
        maxWidth: 1920,
        maxHeight: 1920);
    if (picked == null) return null;
    final bytes = await picked.readAsBytes();
    if (!mounted) return null;
    final result = await Navigator.of(context).push<NewsCropResult>(
      MaterialPageRoute(
        builder: (_) => NewsImageCropScreen(imageBytes: bytes),
        fullscreenDialog: true,
      ),
    );
    if (result == null) return null;
    final file = File(
        '${Directory.systemTemp.path}/news_crop_${DateTime.now().microsecondsSinceEpoch}.png');
    await file.writeAsBytes(result.bytes, flush: true);
    return (file: file, ratio: result.aspectRatio);
  }

  Future<void> _pickAndUploadCover() async {
    if (_uploadingCover) return;
    final cropped = await _pickAndCropImage();
    if (cropped == null) return;
    setState(() {
      _uploadingCover = true;
      _coverLoadError = false;
    });
    try {
      final url = await _cloudinary.uploadImage(cropped.file);
      setState(() {
        _coverUrl = url;
        _coverAspectRatio = cropped.ratio;
      });
    } catch (e) {
      _showError('Falha ao enviar imagem de capa. Verifique sua conexão '
          'e tente novamente.');
    } finally {
      if (mounted) setState(() => _uploadingCover = false);
      try {
        await cropped.file.delete();
      } catch (_) {}
    }
  }

  void _removeCover() {
    setState(() {
      _coverUrl = '';
      _coverAspectRatio = null;
      _coverLoadError = false;
    });
  }

  void _showError(String message) {
    AppMessenger.error(message);
  }

  bool _validate() {
    if (_titleCtrl.text.trim().isEmpty) {
      _showError('O título é obrigatório.');
      FocusScope.of(context).requestFocus(_titleFocusNode);
      return false;
    }
    if (_blocksKey.currentState?.blocks.isEmpty ?? _initialBlocks().isEmpty) {
      _showError('Adicione pelo menos um texto, foto ou vídeo.');
      return false;
    }
    if (_customCategory && _categoryCtrl.text.trim().isEmpty) {
      _showError('Digite o nome da categoria.');
      return false;
    }
    if (_uploadingCover || (_blocksKey.currentState?.hasPending ?? false)) {
      _showError('Aguarde os envios terminarem ou remova os que falharam.');
      return false;
    }
    return true;
  }

  Future<void> _save(PostStatus status) async {
    if (_saving) return; // trava contra duplo toque/salvamento simultâneo
    if (!_validate()) return;
    final previousDisplayStatus = _displayStatus;
    _glowCtrl.repeat(reverse: true);
    setState(() {
      _saving = true;
      _savingLabel = status == PostStatus.published
          ? 'Publicando notícia...'
          : 'Salvando rascunho...';
      _displayStatus = status;
    });
    try {
      final post = _buildPost(status);
      String? savedId = widget.existingPost?.id;
      PushNotificationResult? pushResult;
      if (_isEditing) {
        if (status == PostStatus.published && mounted) {
          setState(() => _savingLabel = 'Publicando e enviando notificação...');
        }
        pushResult =
            await widget.newsService.updateNews(widget.existingPost!.id, post);
      } else {
        if (status == PostStatus.published && mounted) {
          setState(() => _savingLabel = 'Publicando e enviando notificação...');
        }
        final (newId, result) = await widget.newsService.createNews(post);
        savedId = newId;
        pushResult = result;
      }
      await _savePortalFlags(savedId);

      // Feedback padronizado via AppMessenger (identidade visual do app).
      if (status == PostStatus.published && mounted) {
        final bool pushAttempted = pushResult != null;
        final bool success = pushResult?.success ?? false;

        if (!pushAttempted) {
          AppMessenger.success('Notícia atualizada.');
        } else if (success) {
          AppMessenger.success('Notícia publicada e notificação enviada!');
        } else {
          AppMessenger.warning(
            'Publicado, mas o push falhou: ${pushResult.message ?? "Erro desconhecido"}',
          );
        }
      } else if (mounted) {
        AppMessenger.success('Rascunho salvo.');
      }

      if (pushResult != null && !pushResult.success) {
        // Não fecha a tela: o ADM precisa ver o erro do push antes de sair.
        // A notícia já foi salva/publicada normalmente; só o push falhou.
        return;
      }
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) setState(() => _displayStatus = previousDisplayStatus);
      _showError('Falha ao salvar a notícia. Tente novamente em instantes.');
    } finally {
      if (mounted) {
        _glowCtrl.stop();
        setState(() => _saving = false);
      }
    }
  }

  // ── Preview ──────────────────────────────────────────────────────────
  void _openPreview() {
    final draft = _buildPost(_displayStatus);
    final categoryOption = _categoryOptionFor(_categoryCtrl.text.trim());
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _NewsPreviewSheet(
        title: _titleCtrl.text.trim(),
        summary: _summaryCtrl.text.trim(),
        blocks: draft.blocks,
        music: draft.music,
        coverUrl: _coverUrl,
        coverAspectRatio: _coverAspectRatio,
        categoryLabel:
            _categoryCtrl.text.trim().isEmpty ? null : _categoryCtrl.text.trim(),
        categoryColor: categoryOption?.color ?? AppColors.primaryOrange,
      ),
    );
  }

  _EditorCategoryOption? _categoryOptionFor(String label) {
    if (label.isEmpty) return null;
    for (final c in _kEditorCategories) {
      if (c.label.toLowerCase() == label.toLowerCase()) return c;
    }
    return null;
  }

  void _selectCategory(String label) {
    setState(() {
      _customCategory = false;
      _categoryCtrl.text = label;
    });
  }

  void _selectCustomCategory() {
    setState(() {
      // Se havia uma categoria da lista selecionada, limpa o campo para
      // o ADM digitar a nova; se já era personalizada, mantém o texto.
      if (!_customCategory) _categoryCtrl.text = '';
      _customCategory = true;
    });
  }

  // ── UI ───────────────────────────────────────────────────────────────
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      resizeToAvoidBottomInset: true,
      body: Stack(
        children: [
          Positioned.fill(child: Container(color: Colors.black)),
          const Positioned.fill(
            child: RepaintBoundary(
              child: CustomPaint(painter: _EditorStaticBackgroundPainter()),
            ),
          ),
          SafeArea(
            child: Stack(fit: StackFit.expand, children: [
              if (_saving) _buildSavingState(),
              Offstage(
                offstage: _saving,
                child: Column(
                    children: [
                      _buildAppBar(),
                      Expanded(
                        child: SingleChildScrollView(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                          keyboardDismissBehavior:
                              ScrollViewKeyboardDismissBehavior.onDrag,
                          child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                            _StatusBadgeBar(
                              status: _displayStatus,
                              isEditing: _isEditing,
                              onPreview: _openPreview,
                            ),
                            const SizedBox(height: 14),
                            _SectionCard(
                              title: 'Informações da notícia',
                              icon: Icons.info_outline_rounded,
                              children: [
                                _label('Título'),
                                _CounterTextField(
                                  controller: _titleCtrl,
                                  focusNode: _titleFocusNode,
                                  hint: 'Título chamativo e direto da notícia',
                                  maxLines: null,
                                  minLines: 1,
                                ),
                                const SizedBox(height: 14),
                                _label('Resumo / linha fina'),
                                _CounterTextField(
                                  controller: _summaryCtrl,
                                  focusNode: _summaryFocusNode,
                                  hint:
                                      'Resumo curto que aparece na listagem e no compartilhamento',
                                  maxLines: 3,
                                  minLines: 2,
                                  softLimit: _kSummarySoftLimit,
                                ),
                                const SizedBox(height: 14),
                                _label('Categoria'),
                                _CategorySelector(
                                  controller: _categoryCtrl,
                                  customMode: _customCategory,
                                  onSelected: _selectCategory,
                                  onCustomSelected: _selectCustomCategory,
                                ),
                              ],
                            ),
                            const SizedBox(height: 16),
                            _SectionCard(
                              title: 'Portal (site)',
                              icon: Icons.language_rounded,
                              children: [
                                SwitchListTile(
                                  contentPadding: EdgeInsets.zero,
                                  activeColor: AppColors.primaryOrange,
                                  title: const Text(
                                    'Destaque no carrossel do site',
                                    style: TextStyle(
                                      color: Colors.white,
                                      fontSize: 14,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  subtitle: const Text(
                                    'Aparece no carrossel da página inicial do portal '
                                    '(até 5 destaques, os mais recentes primeiro).',
                                    style: TextStyle(
                                      color: AppColors.textSecondary,
                                      fontSize: 12,
                                    ),
                                  ),
                                  value: _portalFeatured,
                                  onChanged: (v) =>
                                      setState(() => _portalFeatured = v),
                                ),
                                SwitchListTile(
                                  contentPadding: EdgeInsets.zero,
                                  activeColor: AppColors.primaryOrange,
                                  title: const Text(
                                    'Conteúdo patrocinado',
                                    style: TextStyle(
                                      color: Colors.white,
                                      fontSize: 14,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  subtitle: const Text(
                                    'O portal identifica a matéria como patrocinada.',
                                    style: TextStyle(
                                      color: AppColors.textSecondary,
                                      fontSize: 12,
                                    ),
                                  ),
                                  value: _portalSponsored,
                                  onChanged: (v) =>
                                      setState(() => _portalSponsored = v),
                                ),
                                if (_portalSponsored) ...[
                                  const SizedBox(height: 8),
                                  _label('Nome do patrocinador'),
                                  _textField(
                                    _sponsorCtrl,
                                    hint: 'Ex.: Loja XYZ',
                                  ),
                                ],
                              ],
                            ),
                            const SizedBox(height: 16),
                            _SectionCard(
                              title: 'Conteúdo',
                              icon: Icons.article_rounded,
                              children: [
                                BlocksEditor(
                                  key: _blocksKey,
                                  initial: _initialBlocks(),
                                  initialMusic: widget.existingPost?.music,
                                ),
                              ],
                            ),
                            const SizedBox(height: 16),
                            _SectionCard(
                              title: 'Mídia',
                              icon: Icons.perm_media_rounded,
                              children: [
                                _CoverSection(
                                  coverUrl: _coverUrl,
                                  aspectRatio: _coverAspectRatio,
                                  uploading: _uploadingCover,
                                  loadError: _coverLoadError,
                                  onPick: _pickAndUploadCover,
                                  onRemove: _removeCover,
                                  onLoadError: () =>
                                      setState(() => _coverLoadError = true),
                                ),
                              ],
                            ),
                            const SizedBox(height: 22),
                            _buildActionButtons(),
                          ]),
                        ),
                      ),
                    ],
                  ),
              ),
            ]),
          ),
        ],
      ),
    );
  }

  Widget _buildSavingState() {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          AnimatedBuilder(
            animation: _glowAnim,
            builder: (_, __) => Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: AppColors.orangeGradient,
                boxShadow: [
                  BoxShadow(
                    color:
                        AppColors.primaryOrange.withOpacity(0.5 * _glowAnim.value),
                    blurRadius: 24,
                    spreadRadius: 2,
                  ),
                ],
              ),
              child: const SizedBox(
                width: 26,
                height: 26,
                child: CircularProgressIndicator(
                  color: Colors.white,
                  strokeWidth: 2.5,
                ),
              ),
            ),
          ),
          const SizedBox(height: 18),
          Text(
            _savingLabel,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 14,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'Não feche o app durante o envio.',
            style: TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12,
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAppBar() {
    return Container(
      padding: const EdgeInsets.fromLTRB(4, 6, 16, 14),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [Colors.black.withOpacity(0.0), Colors.black.withOpacity(0.5)],
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
        ),
      ),
      child: Row(
        children: [
          IconButton(
            tooltip: 'Voltar',
            icon: const Icon(Icons.arrow_back_rounded, color: Colors.white),
            onPressed: () => Navigator.pop(context),
          ),
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              gradient: AppColors.orangeGradient,
              boxShadow: [
                BoxShadow(
                  color: AppColors.primaryOrange.withOpacity(0.35),
                  blurRadius: 12,
                ),
              ],
            ),
            child: Icon(
              _isEditing ? Icons.edit_rounded : Icons.add_rounded,
              color: Colors.white,
              size: 18,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  _isEditing ? 'EDITAR NOTÍCIA' : 'NOVA NOTÍCIA',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 13,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.0,
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  _isEditing
                      ? 'Atualize os dados da matéria'
                      : 'Preencha os dados da matéria',
                  style:
                      const TextStyle(color: AppColors.textSecondary, fontSize: 11),
                ),
              ],
            ),
          ),
          Tooltip(
            message: 'Pré-visualizar',
            child: IconButton(
              icon: const Icon(Icons.visibility_outlined, color: Colors.white70),
              onPressed: _openPreview,
            ),
          ),
        ],
      ),
    );
  }

  Widget _label(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Text(
          text,
          style: const TextStyle(
            color: AppColors.textSecondary,
            fontSize: 12,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.4,
          ),
        ),
      );

  Widget _textField(
    TextEditingController controller, {
    String? hint,
    int maxLines = 1,
    int? minLines,
    FocusNode? focusNode,
    bool quietSelectionHaptics = false,
  }) {
    return TextField(
      controller: controller,
      focusNode: focusNode,
      maxLines: maxLines,
      minLines: minLines,
      textCapitalization: TextCapitalization.sentences,
      style: const TextStyle(color: Colors.white, fontSize: 14, height: 1.4),
      cursorColor: AppColors.primaryOrange,
      // Some Android keyboards fire a strong haptic pulse on every
      // character the selection handle passes over while dragging.
      // That's controlled by the system keyboard, not this widget —
      // but Flutter's own selection-handle-drag haptic (a separate,
      // smaller pulse) can be turned off here for fields where quick,
      // repeated re-selecting is common (ex.: the long content field,
      // used to select snippets to wrap with formatting tags).
      selectionControls: quietSelectionHaptics
          ? _QuietSelectionControls(materialTextSelectionControls)
          : null,
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: const TextStyle(color: Color(0xFF666666), fontSize: 13),
        filled: true,
        fillColor: const Color(0xFF0A0A0A),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: Color(0xFF262626)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: Color(0xFF262626)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: AppColors.primaryOrange, width: 1.3),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      ),
    );
  }

  Widget _buildActionButtons() {
    final bool uploadingAny =
        _uploadingCover;
    return Column(
      children: [
        // RepaintBoundary: o brilho pulsante repinta a cada frame; sem
        // isolar, a lista inteira (campos de texto incluídos) era
        // repintada junto, o tempo todo.
        RepaintBoundary(
          child: AnimatedBuilder(
          animation: _glowAnim,
          builder: (_, child) => Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              boxShadow: [
                BoxShadow(
                  color: AppColors.primaryOrange.withOpacity(0.3 * _glowAnim.value),
                  blurRadius: 18,
                  offset: const Offset(0, 4),
                ),
              ],
            ),
            child: child,
          ),
          child: SizedBox(
            width: double.infinity,
            child: ElevatedButton.icon(
              onPressed:
                  uploadingAny ? null : () => _save(PostStatus.published),
              style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primaryOrange,
                foregroundColor: Colors.white,
                disabledForegroundColor: Colors.white70,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape:
                    RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                elevation: 0,
              ),
              icon: const Icon(Icons.publish_rounded),
              label: Text(
                _isEditing ? 'Salvar alterações e publicar' : 'Publicar',
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
              ),
            ),
          ),
        ),
        ),
        const SizedBox(height: 10),
        SizedBox(
          width: double.infinity,
          child: OutlinedButton.icon(
            onPressed: uploadingAny ? null : () => _save(PostStatus.draft),
            style: OutlinedButton.styleFrom(
              foregroundColor: Colors.white,
              side: const BorderSide(color: Color(0xFF333333)),
              padding: const EdgeInsets.symmetric(vertical: 14),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            icon: const Icon(Icons.save_outlined),
            label: Text(
              _isEditing ? 'Salvar como rascunho' : 'Salvar rascunho',
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ),
      ],
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// SEÇÃO / CARD — agrupa um bloco do formulário (Informações, Conteúdo,
// Mídia) num cartão com título, ícone e o mesmo estilo visual usado em
// toda a tela.
// ═══════════════════════════════════════════════════════════════════
class _SectionCard extends StatelessWidget {
  final String title;
  final IconData icon;
  final List<Widget> children;

  const _SectionCard({
    required this.title,
    required this.icon,
    required this.children,
  });

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            gradient: LinearGradient(
              colors: [
                const Color(0xFF161616).withOpacity(0.82),
                const Color(0xFF0D0D0D).withOpacity(0.82),
              ],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            border: Border.all(color: const Color(0xFF232323)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(icon, color: AppColors.primaryOrange, size: 16),
                  const SizedBox(width: 8),
                  Text(
                    title.toUpperCase(),
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.0,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              ...children,
            ],
          ),
        ),
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// SELO DE STATUS — mostra o status atual da notícia (rascunho,
// publicada, despublicada) e um atalho para pré-visualizar. Puramente
// visual: não altera o PostStatus, que continua decidido pelos botões
// de ação no rodapé da tela.
// ═══════════════════════════════════════════════════════════════════
class _StatusBadgeBar extends StatelessWidget {
  final PostStatus status;
  final bool isEditing;
  final VoidCallback onPreview;

  const _StatusBadgeBar({
    required this.status,
    required this.isEditing,
    required this.onPreview,
  });

  ({String label, Color color, IconData icon}) get _style {
    switch (status) {
      case PostStatus.published:
        return (
          label: 'PUBLICADA',
          color: const Color(0xFF43B581),
          icon: Icons.check_circle_rounded,
        );
      case PostStatus.unpublished:
        return (
          label: 'DESPUBLICADA',
          color: const Color(0xFFFFB300),
          icon: Icons.visibility_off_rounded,
        );
      case PostStatus.draft:
        return (
          label: 'RASCUNHO',
          color: const Color(0xFF9E9E9E),
          icon: Icons.edit_note_rounded,
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = _style;
    return Row(
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(
            color: s.color.withOpacity(0.14),
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: s.color.withOpacity(0.5)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(s.icon, size: 13, color: s.color),
              const SizedBox(width: 6),
              Text(
                s.label,
                style: TextStyle(
                  color: s.color,
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.6,
                ),
              ),
            ],
          ),
        ),
        const Spacer(),
        InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onPreview,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(20),
              border: Border.all(color: const Color(0xFF2A2A2A)),
            ),
            child: const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.visibility_outlined,
                    size: 14, color: Colors.white70),
                SizedBox(width: 6),
                Text(
                  'Pré-visualizar',
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// CAMPO COM CONTADOR DE CARACTERES — usado no título e no resumo.
// Mostra "usados/limite sugerido" e muda de cor quando passa do limite
// recomendado. O limite é apenas visual/orientativo: o campo continua
// aceitando texto além dele, sem travar a digitação.
// ═══════════════════════════════════════════════════════════════════
class _CounterTextField extends StatelessWidget {
  final TextEditingController controller;
  final FocusNode? focusNode;
  final String hint;
  final int? maxLines;
  final int minLines;
  final int? softLimit;

  const _CounterTextField({
    required this.controller,
    required this.hint,
    this.softLimit,
    this.focusNode,
    this.maxLines = 1,
    this.minLines = 1,
  });

  @override
  Widget build(BuildContext context) {
    // Só este campo se reconstrói quando o texto muda (a tela toda não).
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) => _buildField(),
    );
  }

  Widget _buildField() {
    final length = controller.text.runes.length;
    final limit = softLimit; // null = sem limite (ex.: título)
    final overLimit = limit != null && length > limit;
    final nearLimit =
        limit != null && !overLimit && length >= (limit * 0.85).round();
    final counterColor = overLimit
        ? const Color(0xFFEF5350)
        : nearLimit
            ? const Color(0xFFFFB300)
            : AppColors.textSecondary;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: controller,
          focusNode: focusNode,
          maxLines: maxLines,
          minLines: minLines,
          textCapitalization: TextCapitalization.sentences,
          style: const TextStyle(color: Colors.white, fontSize: 14, height: 1.35),
          cursorColor: AppColors.primaryOrange,
          decoration: InputDecoration(
            hintText: hint,
            hintStyle: const TextStyle(color: Color(0xFF666666), fontSize: 13),
            filled: true,
            fillColor: const Color(0xFF0A0A0A),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: BorderSide(
                color: overLimit
                    ? const Color(0xFFEF5350).withOpacity(0.6)
                    : const Color(0xFF262626),
              ),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: BorderSide(
                color: overLimit
                    ? const Color(0xFFEF5350).withOpacity(0.6)
                    : const Color(0xFF262626),
              ),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10),
              borderSide: BorderSide(
                color: overLimit
                    ? const Color(0xFFEF5350)
                    : AppColors.primaryOrange,
                width: 1.3,
              ),
            ),
            contentPadding:
                const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          ),
        ),
        if (limit != null) const SizedBox(height: 4),
        if (limit != null)
        Align(
          alignment: Alignment.centerRight,
          child: Text(
            overLimit
                ? '$length caracteres · acima do recomendado ($limit)'
                : '$length / $limit caracteres',
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w600,
              color: counterColor,
            ),
          ),
        ),
      ],
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// Contador de palavras/caracteres do conteúdo completo — só
// informativo, ao lado do label da seção.
// ═══════════════════════════════════════════════════════════════════
class _CategorySelector extends StatelessWidget {
  final TextEditingController controller;
  final bool customMode;
  final ValueChanged<String> onSelected;
  final VoidCallback onCustomSelected;

  const _CategorySelector({
    required this.controller,
    required this.customMode,
    required this.onSelected,
    required this.onCustomSelected,
  });

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: controller,
      builder: (context, _) {
        final selectedLabel = controller.text.trim();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              height: 40,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _kEditorCategories.length + 1,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final bool isOther = index == _kEditorCategories.length;
                  final cat = isOther
                      ? const _EditorCategoryOption('Outra categoria',
                          FontAwesomeIcons.plus, AppColors.primaryOrange)
                      : _kEditorCategories[index];
                  final isSelected = isOther
                      ? customMode
                      : (!customMode &&
                          selectedLabel.toLowerCase() ==
                              cat.label.toLowerCase());
                  return InkWell(
                    borderRadius: BorderRadius.circular(20),
                    onTap: () =>
                        isOther ? onCustomSelected() : onSelected(cat.label),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 160),
                      padding:
                          const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: isSelected
                            ? cat.color.withOpacity(0.16)
                            : const Color(0xFF0A0A0A),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(
                          color: isSelected
                              ? cat.color.withOpacity(0.7)
                              : const Color(0xFF262626),
                          width: isSelected ? 1.4 : 1,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          FaIcon(cat.icon,
                              size: 12,
                              color: isSelected ? cat.color : Colors.white54),
                          const SizedBox(width: 7),
                          Text(
                            cat.label,
                            style: TextStyle(
                              fontSize: 12.5,
                              fontWeight:
                                  isSelected ? FontWeight.w800 : FontWeight.w500,
                              color: isSelected ? cat.color : Colors.white70,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
            if (customMode)
              Padding(
                padding: const EdgeInsets.only(top: 10),
                child: TextField(
                  controller: controller,
                  textCapitalization: TextCapitalization.words,
                  style: const TextStyle(color: Colors.white, fontSize: 14),
                  cursorColor: AppColors.primaryOrange,
                  decoration: InputDecoration(
                    hintText: 'Nome da categoria (ex.: Fortaleza)',
                    hintStyle:
                        const TextStyle(color: Color(0xFF666666), fontSize: 13),
                    filled: true,
                    fillColor: const Color(0xFF0A0A0A),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: const BorderSide(color: Color(0xFF262626)),
                    ),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: const BorderSide(color: Color(0xFF262626)),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                      borderSide: const BorderSide(
                          color: AppColors.primaryOrange, width: 1.3),
                    ),
                    contentPadding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 12),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// BARRA DE FORMATAÇÃO — negrito, MAIÚSCULAS e destaque (<mark>),
// aplicados sobre o trecho selecionado no campo "Conteúdo completo".
// Mesmas três ações de sempre; só o visual (labels com tooltip) foi
// reforçado.
// ═══════════════════════════════════════════════════════════════════
class _CoverSection extends StatelessWidget {
  final String coverUrl;
  final double? aspectRatio;
  final bool uploading;
  final bool loadError;
  final VoidCallback onPick;
  final VoidCallback onRemove;
  final VoidCallback onLoadError;

  const _CoverSection({
    required this.coverUrl,
    required this.aspectRatio,
    required this.uploading,
    required this.loadError,
    required this.onPick,
    required this.onRemove,
    required this.onLoadError,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Text(
            'Imagem de capa',
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.4,
            ),
          ),
        ),
        ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: _CoverFrame(
            aspectRatio: aspectRatio,
            child: coverUrl.isEmpty
                    ? const _EmptyMediaPlaceholder(
                        icon: Icons.image_outlined,
                        label: 'Nenhuma capa selecionada',
                      )
                    : Stack(
                        fit: StackFit.expand,
                        children: [
                          if (loadError)
                            const _EmptyMediaPlaceholder(
                              icon: Icons.broken_image_outlined,
                              label: 'Não foi possível carregar esta imagem',
                              isError: true,
                            )
                          else
                            Image.network(
                              coverUrl,
                              fit: BoxFit.cover,
                              errorBuilder: (context, error, stack) {
                                WidgetsBinding.instance
                                    .addPostFrameCallback((_) => onLoadError());
                                return const _EmptyMediaPlaceholder(
                                  icon: Icons.broken_image_outlined,
                                  label: 'Não foi possível carregar esta imagem',
                                  isError: true,
                                );
                              },
                              loadingBuilder: (context, child, progress) {
                                if (progress == null) return child;
                                return const _MediaLoadingIndicator(
                                    label: 'Carregando...');
                              },
                            ),
                          if (!loadError)
                            Positioned.fill(
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [
                                      Colors.transparent,
                                      Colors.black.withOpacity(0.35)
                                    ],
                                    begin: Alignment.topCenter,
                                    end: Alignment.bottomCenter,
                                  ),
                                ),
                              ),
                            ),
                          Positioned(
                            top: 8,
                            right: 8,
                            child: Tooltip(
                              message: 'Remover capa',
                              child: GestureDetector(
                                onTap: onRemove,
                                child: const CircleAvatar(
                                  radius: 14,
                                  backgroundColor: Colors.black87,
                                  child: Icon(Icons.close_rounded,
                                      size: 16, color: Colors.white),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
          ),
        ),
        const SizedBox(height: 8),
        SizedBox(
          width: double.infinity,
          child: OutlinedButton.icon(
            onPressed: uploading ? null : onPick,
            style: OutlinedButton.styleFrom(
              foregroundColor: AppColors.primaryOrange,
              side: BorderSide(color: AppColors.primaryOrange.withOpacity(0.5)),
              padding: const EdgeInsets.symmetric(vertical: 12),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              backgroundColor: AppColors.primaryOrange.withOpacity(0.06),
            ),
            icon: uploading
                ? const SizedBox(
                    width: 14,
                    height: 14,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: AppColors.primaryOrange),
                  )
                : Icon(coverUrl.isEmpty ? Icons.image_rounded : Icons.sync_alt_rounded,
                    size: 18),
            label: Text(
              uploading
                  ? 'Enviando imagem...'
                  : (coverUrl.isEmpty ? 'Escolher capa' : 'Trocar capa'),
              style: const TextStyle(fontWeight: FontWeight.w700),
            ),
          ),
        ),
      ],
    );
  }
}

/// Moldura da capa: usa a proporção escolhida no recorte (a imagem
/// aparece inteira, sem corte) ou altura fixa para capas antigas.
class _CoverFrame extends StatelessWidget {
  final double? aspectRatio;
  final Widget child;
  const _CoverFrame({required this.aspectRatio, required this.child});

  @override
  Widget build(BuildContext context) {
    final box = Container(
      width: double.infinity,
      height: aspectRatio == null ? 170 : null,
      color: const Color(0xFF0A0A0A),
      child: child,
    );
    return aspectRatio == null
        ? box
        : AspectRatio(aspectRatio: aspectRatio!, child: box);
  }
}

class _MediaLoadingIndicator extends StatelessWidget {
  final String label;
  const _MediaLoadingIndicator({required this.label});

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(
            width: 22,
            height: 22,
            child: CircularProgressIndicator(
                strokeWidth: 2.4, color: AppColors.primaryOrange),
          ),
          const SizedBox(height: 10),
          Text(
            label,
            style: const TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}

class _EmptyMediaPlaceholder extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isError;
  const _EmptyMediaPlaceholder({
    required this.icon,
    required this.label,
    this.isError = false,
  });

  @override
  Widget build(BuildContext context) {
    final color = isError ? const Color(0xFFEF5350) : Colors.white24;
    return Container(
      decoration: BoxDecoration(
        border: Border.all(
          color: isError ? color.withOpacity(0.4) : const Color(0xFF262626),
        ),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, color: color, size: 30),
            const SizedBox(height: 8),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: isError ? color : Colors.white38,
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// GALERIA DE IMAGENS — o código de galeria já existia no modelo/serviço
// (PostModel.gallery, AdminNewsService salva 'galeria'), mas não tinha
// interface própria: era só uma List<String> preenchida em initState e
// devolvida em _buildPost. Esta seção passa a mostrar essas imagens de
// verdade (thumbnails), permite adicionar, remover e reordenar — sem
// mudar o formato de dados (continua List<String> de URLs Cloudinary).
// ═══════════════════════════════════════════════════════════════════
class _NewsPreviewSheet extends StatelessWidget {
  final List<ContentBlock> blocks;
  final PostMusic? music;
  final String title;
  final String summary;
  final String coverUrl;
  final double? coverAspectRatio;
  final String? categoryLabel;
  final Color categoryColor;

  const _NewsPreviewSheet({
    required this.blocks,
    required this.music,
    required this.title,
    required this.summary,
    required this.coverUrl,
    required this.coverAspectRatio,
    required this.categoryLabel,
    required this.categoryColor,
  });

  @override
  Widget build(BuildContext context) {
    final mq = MediaQuery.of(context);
    return DraggableScrollableSheet(
      initialChildSize: 0.86,
      maxChildSize: 0.95,
      minChildSize: 0.5,
      expand: false,
      builder: (context, scrollController) {
        return Container(
          decoration: const BoxDecoration(
            color: Color(0xFF0B0B0B),
            borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
            border: Border.fromBorderSide(BorderSide(color: Color(0xFF232323))),
          ),
          child: Column(
            children: [
              const SizedBox(height: 10),
              Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: const Color(0xFF333333),
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
                child: Row(
                  children: [
                    const Icon(Icons.visibility_outlined,
                        color: AppColors.primaryOrange, size: 16),
                    const SizedBox(width: 8),
                    const Text(
                      'PRÉ-VISUALIZAÇÃO',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1.0,
                      ),
                    ),
                    const Spacer(),
                    IconButton(
                      icon: const Icon(Icons.close_rounded, color: Colors.white70),
                      onPressed: () => Navigator.pop(context),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: ListView(
                  controller: scrollController,
                  padding: EdgeInsets.fromLTRB(
                      16, 0, 16, 24 + mq.viewPadding.bottom),
                  children: [
                    if (coverUrl.isNotEmpty)
                      ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: Image.network(
                          coverUrl,
                          height: coverAspectRatio == null ? 190 : null,
                          width: double.infinity,
                          fit: BoxFit.cover,
                          errorBuilder: (context, error, stack) =>
                              const _EmptyMediaPlaceholder(
                            icon: Icons.broken_image_outlined,
                            label: 'Não foi possível carregar a capa',
                            isError: true,
                          ),
                        ),
                      )
                    else
                      const _EmptyMediaPlaceholder(
                        icon: Icons.image_outlined,
                        label: 'Sem imagem de capa',
                      ),
                    const SizedBox(height: 14),
                    if (categoryLabel != null)
                      Container(
                        padding:
                            const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                        decoration: BoxDecoration(
                          color: categoryColor.withOpacity(0.16),
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(color: categoryColor.withOpacity(0.6)),
                        ),
                        child: Text(
                          categoryLabel!.toUpperCase(),
                          style: TextStyle(
                            color: categoryColor,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 0.6,
                          ),
                        ),
                      ),
                    const SizedBox(height: 10),
                    Text(
                      title.isEmpty ? 'Sem título' : title,
                      style: TextStyle(
                        color: title.isEmpty ? Colors.white38 : Colors.white,
                        fontSize: 21,
                        fontWeight: FontWeight.w900,
                        height: 1.25,
                      ),
                    ),
                    if (summary.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(
                        summary,
                        style: const TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 14,
                          fontWeight: FontWeight.w500,
                          height: 1.4,
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    PostBlocksView(blocks: blocks, music: music),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// FUNDO ESTÁTICO (sem animação) — apenas os dois glows radiais fixos.
// Trocado por não-animado porque esta é a tela de formulário (editor de
// notícia): antes tinha um AnimationController rodando em loop
// infinito repintando partículas a 60fps, o que pesava bastante ao
// sair/voltar do app nesta tela (ex.: puxar notificações). Como é uma
// tela de digitação/upload, não precisa de fogo se movendo atrás —
// aqui é só um CustomPaint pintado uma única vez, sem custo por frame.
class _EditorStaticBackgroundPainter extends CustomPainter {
  const _EditorStaticBackgroundPainter();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(
      Rect.fromLTWH(0, 0, size.width, size.height),
      Paint()..color = Colors.black,
    );

    final orbPaint = Paint()
      ..shader = RadialGradient(
        colors: [
          const Color(0xFFFF6B00).withOpacity(0.16),
          Colors.transparent,
        ],
      ).createShader(Rect.fromCircle(
        center: Offset(size.width * 0.12, size.height * 0.04),
        radius: size.width * 0.85,
      ));
    canvas.drawCircle(
      Offset(size.width * 0.12, size.height * 0.04),
      size.width * 0.85,
      orbPaint,
    );

    final orbPaint2 = Paint()
      ..shader = RadialGradient(
        colors: [
          const Color(0xFFFF2200).withOpacity(0.10),
          Colors.transparent,
        ],
      ).createShader(Rect.fromCircle(
        center: Offset(size.width * 0.92, size.height * 0.85),
        radius: size.width * 0.75,
      ));
    canvas.drawCircle(
      Offset(size.width * 0.92, size.height * 0.85),
      size.width * 0.75,
      orbPaint2,
    );
  }

  @override
  bool shouldRepaint(_EditorStaticBackgroundPainter old) => false;
}

// ═══════════════════════════════════════════════════════════════════
// CONTROLLER COM PRÉVIA VISUAL DE FORMATAÇÃO
// Envolve os TextSelectionControls padrão do Material só para remover
// o retorno háptico que o Flutter dispara ao arrastar as alças de
// seleção (início/fim do trecho selecionado). Em campos longos, onde
// o ADM fica selecionando e reselecionando trechos várias vezes para
// aplicar negrito/destaque, esse pulso constante incomoda. O resto do
// comportamento (alças, menu de copiar/colar, toque duplo) continua
// idêntico ao padrão — só o handleHaptic vira um no-op.
class _QuietSelectionControls extends TextSelectionControls {
  _QuietSelectionControls(this._base);

  final TextSelectionControls _base;

  @override
  void handleHaptic() {
    // Sem feedback tátil próprio do Flutter aqui. A vibração mais forte
    // que pode aparecer ao arrastar a seleção normalmente vem do
    // teclado do Android (Gboard), não deste widget, e não tem como
    // ser controlada pelo app.
  }

  @override
  Widget buildHandle(
    BuildContext context,
    TextSelectionHandleType type,
    double textLineHeight, [
    VoidCallback? onTap,
  ]) =>
      _base.buildHandle(context, type, textLineHeight, onTap);

  @override
  Widget buildToolbar(
    BuildContext context,
    Rect globalEditableRegion,
    double textLineHeight,
    Offset selectionMidpoint,
    List<TextSelectionPoint> endpoints,
    TextSelectionDelegate delegate,
    ValueListenable<ClipboardStatus>? clipboardStatus,
    Offset? lastSecondaryTapDownPosition,
  ) =>
      _base.buildToolbar(
        context,
        globalEditableRegion,
        textLineHeight,
        selectionMidpoint,
        endpoints,
        delegate,
        clipboardStatus,
        lastSecondaryTapDownPosition,
      );

  @override
  Size getHandleSize(double textLineHeight) => _base.getHandleSize(textLineHeight);

  @override
  Offset getHandleAnchor(TextSelectionHandleType type, double textLineHeight) =>
      _base.getHandleAnchor(type, textLineHeight);

  @override
  bool canCut(TextSelectionDelegate delegate) => _base.canCut(delegate);

  @override
  bool canCopy(TextSelectionDelegate delegate) => _base.canCopy(delegate);

  @override
  bool canPaste(TextSelectionDelegate delegate) => _base.canPaste(delegate);

  @override
  bool canSelectAll(TextSelectionDelegate delegate) => _base.canSelectAll(delegate);

  @override
  void handleCut(TextSelectionDelegate delegate) => _base.handleCut(delegate);

  @override
  void handleCopy(TextSelectionDelegate delegate) => _base.handleCopy(delegate);

  @override
  Future<void> handlePaste(TextSelectionDelegate delegate) => _base.handlePaste(delegate);

  @override
  void handleSelectAll(TextSelectionDelegate delegate) => _base.handleSelectAll(delegate);
}