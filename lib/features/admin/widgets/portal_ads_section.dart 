import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../../../config/app_colors.dart';
import '../../../services/cloudinary_upload_service.dart';
import '../../../widgets/app_messenger.dart';
import '../services/admin_config_service.dart';

/// Seção "Anúncios do portal (site)" da aba de anúncios do painel admin.
///
/// Cadastra, substitui, ativa e desativa o anúncio de cada espaço do site
/// (horizontenews.app.br). Os dados ficam em `app_config/portal_ads` e o
/// portal lê em tempo quase real. O app Android não usa estes campos.
///
/// Regra: espaço que nunca foi salvo continua mostrando o banner de
/// parceria da "Barra de anúncios" (comportamento anterior); espaço salvo
/// como desativado não mostra nada (sem espaço vazio no site).
class PortalAdsSection extends StatelessWidget {
  final AdminConfigService configService;
  const PortalAdsSection({required this.configService, Key? key})
      : super(key: key);

  static const List<_SlotInfo> _slots = [
    _SlotInfo(
      id: 'top',
      title: 'Topo do site',
      subtitle: 'Faixa larga no alto da página inicial, categorias e vídeos.',
    ),
    _SlotInfo(
      id: 'feed',
      title: 'Entre as notícias',
      subtitle: 'Aparece no meio da lista de últimas notícias.',
    ),
    _SlotInfo(
      id: 'side',
      title: 'Barra lateral',
      subtitle: 'Coluna lateral (computador) e abaixo do texto (celular).',
    ),
    _SlotInfo(
      id: 'article',
      title: 'Dentro das matérias',
      subtitle: 'Aparece no meio do texto de cada matéria.',
    ),
    _SlotInfo(
      id: 'footer',
      title: 'Rodapé',
      subtitle: 'Faixa acima do rodapé em todas as páginas.',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Row(
          children: [
            Icon(Icons.language_rounded,
                color: AppColors.primaryOrange, size: 20),
            SizedBox(width: 8),
            Text(
              'Anúncios do portal (site)',
              style: TextStyle(
                color: Colors.white,
                fontSize: 15,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        const Text(
          'Um anúncio para cada espaço do site. Escolha a imagem, o link e '
          'toque em Salvar. Use o botão Ativo para ligar ou desligar sem '
          'perder o cadastro. As mudanças aparecem no site em poucos minutos.',
          style: TextStyle(color: AppColors.textSecondary, fontSize: 12.5),
        ),
        const SizedBox(height: 14),
        StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
          stream: configService.portalAdsStream(),
          builder: (context, snapshot) {
            final data = snapshot.data?.data() ?? const <String, dynamic>{};
            return Column(
              children: [
                for (final slot in _slots)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: _PortalAdSlotCard(
                      key: ValueKey('portal_ad_${slot.id}'),
                      info: slot,
                      data: data[slot.id] is Map
                          ? Map<String, dynamic>.from(data[slot.id] as Map)
                          : null,
                      configService: configService,
                    ),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _SlotInfo {
  final String id;
  final String title;
  final String subtitle;
  const _SlotInfo({
    required this.id,
    required this.title,
    required this.subtitle,
  });
}

class _PortalAdSlotCard extends StatefulWidget {
  final _SlotInfo info;
  final Map<String, dynamic>? data;
  final AdminConfigService configService;

  const _PortalAdSlotCard({
    required this.info,
    required this.data,
    required this.configService,
    Key? key,
  }) : super(key: key);

  @override
  State<_PortalAdSlotCard> createState() => _PortalAdSlotCardState();
}

class _PortalAdSlotCardState extends State<_PortalAdSlotCard> {
  final _cloudinary = CloudinaryUploadService();
  final _picker = ImagePicker();
  final _nameCtrl = TextEditingController();
  final _linkCtrl = TextEditingController();

  bool _enabled = false;
  String _imageUrl = '';
  bool _synced = false;
  bool _uploading = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _syncFromData();
  }

  @override
  void didUpdateWidget(covariant _PortalAdSlotCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncFromData();
  }

  // Copia o valor salvo uma única vez (primeira carga) para não sobrescrever
  // o que o admin está digitando.
  void _syncFromData() {
    final d = widget.data;
    if (_synced || d == null) return;
    _synced = true;
    _enabled = d['enabled'] == true;
    _imageUrl = (d['imageUrl'] as String?) ?? '';
    _nameCtrl.text = (d['name'] as String?) ?? '';
    _linkCtrl.text = (d['linkUrl'] as String?) ?? '';
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _linkCtrl.dispose();
    super.dispose();
  }

  void _snack(String message, {bool error = false}) {
    if (error) {
      AppMessenger.error(message);
    } else {
      AppMessenger.success(message);
    }
  }

  Future<void> _pickImage() async {
    final picked =
        await _picker.pickImage(source: ImageSource.gallery, imageQuality: 85);
    if (picked == null) return;
    setState(() => _uploading = true);
    try {
      final url = await _cloudinary.uploadImage(File(picked.path));
      if (mounted) setState(() => _imageUrl = url);
    } catch (e) {
      if (mounted) _snack('Falha ao enviar imagem: $e', error: true);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _save({required bool enabled, bool quiet = false}) async {
    final link = _linkCtrl.text.trim();
    if (enabled && _imageUrl.isEmpty) {
      _snack('Escolha uma imagem antes de ativar este espaço.', error: true);
      return;
    }
    if (link.isNotEmpty &&
        !(link.startsWith('https://') || link.startsWith('http://'))) {
      _snack('O link precisa começar com https://', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      await widget.configService.setPortalAdSlot(
        slot: widget.info.id,
        enabled: enabled,
        name: _nameCtrl.text.trim(),
        imageUrl: _imageUrl,
        linkUrl: link,
      );
      if (mounted) {
        setState(() => _enabled = enabled);
        if (!quiet) _snack('Anúncio salvo.');
      }
    } catch (e) {
      if (mounted) _snack('Erro ao salvar: $e', error: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  InputDecoration _fieldDecoration(String hint) {
    return InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(color: AppColors.textMuted),
      filled: true,
      fillColor: const Color(0xFF151515),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: BorderSide.none,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final configured = widget.data != null;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFF0A0A0A),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: _enabled ? const Color(0xFF66BB6A) : AppColors.borderDark,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.info.title,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      widget.info.subtitle,
                      style: const TextStyle(
                        color: AppColors.textSecondary,
                        fontSize: 11.5,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                children: [
                  Switch(
                    value: _enabled,
                    activeColor: const Color(0xFF66BB6A),
                    // Liga/desliga na hora (só se já existe imagem).
                    onChanged: _saving
                        ? null
                        : (value) => _save(enabled: value, quiet: true),
                  ),
                  Text(
                    _enabled ? 'Ativo' : 'Desativado',
                    style: TextStyle(
                      color: _enabled
                          ? const Color(0xFF66BB6A)
                          : AppColors.textSecondary,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ],
          ),
          if (!configured)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'Ainda não configurado: o site usa o banner de parceria '
                'padrão neste espaço.',
                style: TextStyle(color: AppColors.textMuted, fontSize: 11),
              ),
            ),
          const SizedBox(height: 14),
          if (_imageUrl.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: Image.network(
                  _imageUrl,
                  height: 70,
                  width: double.infinity,
                  fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(
                    height: 70,
                    color: const Color(0xFF151515),
                    alignment: Alignment.center,
                    child: const Text(
                      'Não foi possível carregar a imagem',
                      style:
                          TextStyle(color: AppColors.textMuted, fontSize: 11),
                    ),
                  ),
                ),
              ),
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: _uploading ? null : _pickImage,
              style: OutlinedButton.styleFrom(
                foregroundColor: AppColors.primaryOrange,
                side: const BorderSide(
                    color: AppColors.primaryOrange, width: 1.2),
              ),
              icon: _uploading
                  ? const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(
                          strokeWidth: 2, color: AppColors.primaryOrange),
                    )
                  : const Icon(Icons.image_rounded, size: 18),
              label: Text(
                _imageUrl.isEmpty ? 'Escolher imagem' : 'Trocar imagem',
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
          ),
          const SizedBox(height: 14),
          const Text(
            'Nome do anunciante',
            style: TextStyle(
                color: AppColors.textSecondary,
                fontSize: 12,
                fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _nameCtrl,
            style: const TextStyle(color: Colors.white, fontSize: 13),
            decoration: _fieldDecoration('Ex.: Loja XYZ'),
          ),
          const SizedBox(height: 14),
          const Text(
            'Link ao tocar no anúncio (opcional)',
            style: TextStyle(
                color: AppColors.textSecondary,
                fontSize: 12,
                fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _linkCtrl,
            style: const TextStyle(color: Colors.white, fontSize: 13),
            keyboardType: TextInputType.url,
            decoration: _fieldDecoration('https://...'),
          ),
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: _saving ? null : () => _save(enabled: _enabled),
              child: _saving
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(
                          strokeWidth: 2, color: AppColors.primaryOrange),
                    )
                  : const Text(
                      'Salvar',
                      style: TextStyle(
                        color: AppColors.primaryOrange,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}