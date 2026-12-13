import 'package:audioplayers/audioplayers.dart';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_widget_from_html/flutter_widget_from_html.dart';
import '../config/app_colors.dart';
import '../models/content_block.dart';
import '../models/post_model.dart';
import '../utils/plain_text_html_converter.dart';
import 'post_video_player.dart';

/// Corpo da matéria em blocos, com música. Usado pela tela da matéria e
/// pela prévia do editor, para as duas ficarem iguais.
class PostBlocksView extends StatefulWidget {
  final List<ContentBlock> blocks;
  final PostMusic? music;
  const PostBlocksView({super.key, required this.blocks, this.music});

  @override
  State<PostBlocksView> createState() => _PostBlocksViewState();
}

class _PostBlocksViewState extends State<PostBlocksView>
    with WidgetsBindingObserver {
  AudioPlayer? _player;
  final _activeVideo = ValueNotifier<Object?>(null);
  final _loud = <String>{}; // vídeos com som original tocando
  bool _wanted = false; // o leitor quer ouvir a música
  bool _userPaused = false;
  bool _playing = false;
  double _volume = 0.7;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (widget.music == null) return;
    final p = _player = AudioPlayer();
    p.setAudioContext(AudioContext(
        android:
            const AudioContextAndroid(audioFocus: AndroidAudioFocus.none)));
    p.setReleaseMode(ReleaseMode.loop);
    p.onPlayerStateChanged.listen((s) {
      if (mounted) setState(() => _playing = s == PlayerState.playing);
    });
    p.onPositionChanged.listen((d) {
      if (mounted) setState(() => _position = d);
    });
    p.onDurationChanged.listen((d) {
      if (mounted) setState(() => _duration = d);
    });
  }

  /// Ponto único que decide se a música toca.
  Future<void> _sync() async {
    final p = _player;
    if (p == null) return;
    try {
      if (_wanted && _loud.isEmpty) {
        if (p.state == PlayerState.paused) {
          await p.resume();
        } else if (p.state != PlayerState.playing) {
          await p.play(UrlSource(widget.music!.url), volume: _volume);
        }
      } else if (p.state == PlayerState.playing) {
        await p.pause();
      }
    } catch (_) {}
  }

  void _toggle() {
    if (_playing) {
      _wanted = false;
      _userPaused = true;
    } else {
      _wanted = true;
      _userPaused = false;
      _activeVideo.value = this; // pausa o vídeo que estiver tocando
      _loud.clear();
    }
    _sync();
  }

  void _onVideo(ContentBlock b, bool playing) {
    if (b.originalAudio) {
      playing ? _loud.add(b.id) : _loud.remove(b.id);
    } else if (playing && !_userPaused) {
      _wanted = true;
    }
    _sync();
  }

  void _stopAll() {
    _wanted = false;
    _activeVideo.value = this;
    _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) _stopAll();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Outra tela por cima desta: silencia.
    if (!TickerMode.of(context)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _stopAll();
      });
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _player?.dispose();
    _activeVideo.dispose();
    super.dispose();
  }

  Widget _musicBar() {
    final max = _duration.inMilliseconds.toDouble().clamp(1.0, double.infinity);
    return Container(
      margin: const EdgeInsets.fromLTRB(20, 0, 20, 16),
      padding: const EdgeInsets.symmetric(horizontal: 6),
      decoration: BoxDecoration(
        color: const Color(0xFF141414),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.primaryOrange.withOpacity(0.4)),
      ),
      child: Column(children: [
        Row(children: [
          IconButton(
              onPressed: _toggle,
              icon: Icon(
                  _playing ? Icons.pause_rounded : Icons.play_arrow_rounded,
                  color: AppColors.primaryOrange)),
          Expanded(
              child: Text(widget.music!.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontSize: 12))),
          const Icon(Icons.volume_up_rounded, color: Colors.white54, size: 16),
          SizedBox(
            width: 100,
            child: Slider(
                value: _volume,
                activeColor: AppColors.primaryOrange,
                onChanged: (v) {
                  setState(() => _volume = v);
                  _player?.setVolume(v);
                }),
          ),
        ]),
        LinearProgressIndicator(
            value: (_position.inMilliseconds / max).clamp(0.0, 1.0),
            minHeight: 2,
            color: AppColors.primaryOrange,
            backgroundColor: Colors.white12),
      ]),
    );
  }

  Widget _block(ContentBlock b) {
    switch (b.type) {
      case BlockType.text:
        return ArticleHtml(
            key: ValueKey(b.id),
            content: PlainTextHtmlConverter.ensureHtml(b.text));
      case BlockType.photo:
        return Padding(
          key: ValueKey(b.id),
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(14),
            child: CachedNetworkImage(
                imageUrl: b.url,
                memCacheWidth: 1080,
                width: double.infinity,
                fit: BoxFit.fitWidth,
                errorWidget: (_, __, ___) =>
                    const Icon(Icons.broken_image_outlined)),
          ),
        );
      case BlockType.video:
        return PostVideoPlayer(
          key: ValueKey(b.id),
          videoUrl: b.url,
          frameConfig: VideoFrameConfig.fromMap(b.frame),
          silent: !b.originalAudio,
          active: _activeVideo,
          onPlaying: (playing) => _onVideo(b, playing),
        );
    }
  }

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (widget.music != null) _musicBar(),
          for (final b in widget.blocks) _block(b),
        ],
      );
}

/// Texto da matéria com o estilo do app.
class ArticleHtml extends StatelessWidget {
  final String content;
  const ArticleHtml({super.key, required this.content});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final textColor =
        isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight;
    final secondaryColor = isDark
        ? AppColors.textSecondaryDark
        : AppColors.textSecondaryLight;

    String colorToCss(Color c) =>
        'rgba(${c.red}, ${c.green}, ${c.blue}, ${c.opacity})';

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: HtmlWidget(
        content,
        textStyle: const TextStyle(fontFamily: 'Roboto'),
        customStylesBuilder: (element) {
          switch (element.localName) {
            case 'p':
              return {
                'font-size': '14.5px',
                'line-height': '1.85',
                'color': colorToCss(secondaryColor),
                'font-weight': 'normal',
                'margin': '0 0 20px 0',
                'display': 'block',
              };
            case 'br':
              return {'display': 'none'};
            case 'h1':
              return {
                'font-size': '22px',
                'font-weight': '800',
                'color': colorToCss(AppColors.primaryOrange),
                'margin': '24px 0 10px 0',
                'display': 'block',
              };
            case 'h2':
              return {
                'font-size': '20px',
                'font-weight': '700',
                'color': colorToCss(AppColors.primaryOrangeLight),
                'margin': '20px 0 8px 0',
                'display': 'block',
              };
            case 'h3':
              return {
                'font-size': '18px',
                'font-weight': '700',
                'color': colorToCss(AppColors.primaryOrangeLight),
                'margin': '16px 0 6px 0',
                'display': 'block',
              };
            case 'a':
              return {
                'color': colorToCss(AppColors.primaryOrange),
                'text-decoration': 'underline',
              };
            case 'strong':
            case 'b':
              return {
                'font-weight': '700',
                'color': colorToCss(textColor),
              };
            case 'em':
              return {
                'font-style': 'italic',
                'color': colorToCss(secondaryColor),
              };
            case 'blockquote':
              return {
                'border-left':
                    '3px solid ${colorToCss(AppColors.primaryOrange)}',
                'padding-left': '16px',
                'margin': '16px 0 20px 0',
                'font-style': 'italic',
                'color': colorToCss(secondaryColor),
                'font-size': '14.5px',
              };
            case 'ul':
            case 'ol':
              return {
                'margin': '0 0 16px 4px',
                'padding': '0',
              };
            case 'li':
              return {
                'font-size': '14.5px',
                'line-height': '1.8',
                'color': colorToCss(secondaryColor),
                'font-weight': 'normal',
                'margin': '0 0 8px 0',
              };
            case 'img':
              return {
                'margin': '16px 0',
                'padding': '0',
                'display': 'block',
              };
            case 'div':
            case 'span':
              return {'margin': '0', 'padding': '0'};
            case 'mark':
              return {
                'background-color': 'transparent',
                'color': colorToCss(AppColors.primaryOrange),
                'font-weight': '800',
                'padding': '0',
                'margin': '0',
              };
            default:
              return null;
          }
        },
      ),
    );
  }
}