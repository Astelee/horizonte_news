import 'package:flutter/material.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:url_launcher/url_launcher.dart';
import '../config/app_colors.dart';
import '../config/app_routes.dart';
import '../widgets/app_messenger.dart';
import '../services/private_profile_service.dart';
import '../services/username_service.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({Key? key}) : super(key: key);

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen>
    with TickerProviderStateMixin {
  final _formKey = GlobalKey<FormState>();
  final _usernameController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  bool _obscurePassword = true;
  bool _obscureConfirm = true;
  bool _isLoading = false;
  bool _checkingUsername = false;
  bool _usernameAvailable = false;
  String? _errorMessage;
  String? _usernameError;

  // ── Novo: data de nascimento ──────────────────────────────────────
  DateTime? _birthDate;

  // ── Novo: aceite dos termos ───────────────────────────────────────
  bool _acceptedTerms = false;

  // ── Novo: controla se o botão "Criar Conta" pode ser habilitado ──
  bool _canSubmit = false;

    static const String _termsUrl =
      'https://astelee.github.io/horizonte_termos/';
  static const String _privacyUrl =
      'https://astelee.github.io/horizonte-news-privacy/';

  late AnimationController _glowController;
  late Animation<double> _glowAnim;

  // ── Novo: animação de entrada do formulário ───────────────────────
  late AnimationController _formAnimController;
  late Animation<double> _formFadeAnim;
  late Animation<Offset> _formSlideAnim;

  @override
  void initState() {
    super.initState();

    _glowController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 3),
    )..repeat(reverse: true);
    _glowAnim = Tween<double>(begin: 0.4, end: 1.0).animate(
      CurvedAnimation(parent: _glowController, curve: Curves.easeInOut),
    );

    _formAnimController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    );
    _formFadeAnim = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(parent: _formAnimController, curve: Curves.easeOut),
    );
    _formSlideAnim =
        Tween<Offset>(begin: const Offset(0, 0.06), end: Offset.zero).animate(
      CurvedAnimation(
          parent: _formAnimController, curve: Curves.easeOutCubic),
    );
    Future.delayed(const Duration(milliseconds: 150), () {
      if (mounted) _formAnimController.forward();
    });

    // Verifica disponibilidade do username com debounce
    _usernameController.addListener(_onUsernameChanged);

    // Novo: revalida o formulário a cada mudança para controlar o botão
    _emailController.addListener(_revalidate);
    _passwordController.addListener(_onPasswordChanged);
    _confirmPasswordController.addListener(_onPasswordChanged);
  }

  @override
  void dispose() {
    _usernameController.removeListener(_onUsernameChanged);
    _emailController.removeListener(_revalidate);
    _passwordController.removeListener(_onPasswordChanged);
    _confirmPasswordController.removeListener(_onPasswordChanged);
    _usernameController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    _glowController.dispose();
    _formAnimController.dispose();
    super.dispose();
  }

  // ── Senhas em tempo real ─────────────────────────────────────────
  // Roda a cada letra digitada em QUALQUER um dos dois campos de senha,
  // então o aviso aparece (e some) na hora, inclusive quando o usuário
  // volta e altera a primeira senha depois de preencher a confirmação.
  void _onPasswordChanged() {
    setState(() {});
    _revalidate();
  }

  bool get _passwordsMismatch =>
      _confirmPasswordController.text.isNotEmpty &&
      _confirmPasswordController.text != _passwordController.text;

  bool get _passwordsMatch =>
      _confirmPasswordController.text.isNotEmpty &&
      _confirmPasswordController.text == _passwordController.text;

  // ── Debounce para verificar username ─────────────────────────────
  DateTime _lastCheck = DateTime.now();

  void _onUsernameChanged() {
    final value = _usernameController.text.trim();
    setState(() {
      _usernameAvailable = false;
      _usernameError = null;
    });
    _revalidate();

    if (value.length < 3) return;

    _lastCheck = DateTime.now();
    final checkTime = _lastCheck;

    Future.delayed(const Duration(milliseconds: 600), () {
      if (checkTime == _lastCheck && mounted) {
        _checkUsernameAvailability(value);
      }
    });
  }

  Future<void> _checkUsernameAvailability(String username) async {
    if (username.length < 3) return;

    setState(() => _checkingUsername = true);

    try {
      final available = await UsernameService.isAvailable(username);

      // Ignora resposta velha: o usuário pode ter continuado digitando.
      if (mounted && _usernameController.text.trim() == username) {
        setState(() {
          _usernameAvailable = available;
          _usernameError = available ? null : 'Este ID já está em uso.';
          _checkingUsername = false;
        });
        _revalidate();
      }
    } catch (_) {
      // Nunca engolir em silêncio: sem isso o botão fica cinza sem motivo.
      if (mounted) {
        setState(() {
          _checkingUsername = false;
          _usernameAvailable = false;
          _usernameError =
              'Não foi possível verificar o ID. Confira sua internet.';
        });
      }
    }
  }

  // ── Formata o username: só letras, números e _ ───────────────────
  String _formatUsername(String value) {
    return value
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9_]'), '');
  }

  // ── Novo: cálculo correto de idade (considera mês/dia) ────────────
  int _calculateAge(DateTime birthDate) {
    final today = DateTime.now();
    int age = today.year - birthDate.year;
    final hasHadBirthdayThisYear = (today.month > birthDate.month) ||
        (today.month == birthDate.month && today.day >= birthDate.day);
    if (!hasHadBirthdayThisYear) age--;
    return age;
  }

  String _formatDate(DateTime date) {
    final d = date.day.toString().padLeft(2, '0');
    final m = date.month.toString().padLeft(2, '0');
    final y = date.year.toString();
    return '$d/$m/$y';
  }

  bool get _isBirthDateValid =>
      _birthDate != null && _calculateAge(_birthDate!) >= 16;

  // ── Novo: revalida todas as condições para habilitar o botão ─────
  void _revalidate() {
    final usernameOk =
        _usernameAvailable && _usernameController.text.trim().length >= 3;
    final emailOk = _emailController.text.trim().isNotEmpty &&
        _emailController.text.trim().contains('@');
    final passwordOk = _passwordController.text.length >= 6;
    final confirmOk = _confirmPasswordController.text.isNotEmpty &&
        _confirmPasswordController.text == _passwordController.text;

    final canSubmit = usernameOk &&
        emailOk &&
        passwordOk &&
        confirmOk &&
        _isBirthDateValid &&
        _acceptedTerms;

    if (canSubmit != _canSubmit) {
      setState(() => _canSubmit = canSubmit);
    }
  }

  // ── Novo: abre o seletor de data nativo, com tema do app ─────────
  Future<void> _pickBirthDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(now.year - 18, now.month, now.day),
      firstDate: DateTime(now.year - 120, 1, 1),
      lastDate: now,
      helpText: 'DATA DE NASCIMENTO',
      cancelText: 'CANCELAR',
      confirmText: 'CONFIRMAR',
      builder: (context, child) {
        return Theme(
          data: Theme.of(context).copyWith(
            colorScheme: const ColorScheme.dark(
              primary: AppColors.primaryOrange,
              onPrimary: Colors.white,
              surface: Color(0xFF141414),
              onSurface: Colors.white,
            ),
            dialogBackgroundColor: const Color(0xFF0A0A0A),
          ),
          child: child!,
        );
      },
    );

    if (picked != null) {
      setState(() => _birthDate = picked);
      _revalidate();
    }
  }

  // ── Novo: abre os links de Termos / Privacidade ──────────────────
  Future<void> _openUrl(String url) async {
    final uri = Uri.parse(url);
    try {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } catch (_) {
      if (mounted) {
        AppMessenger.error('Não foi possível abrir o link.');
      }
    }
  }

  Future<void> _handleRegister() async {
    if (!_formKey.currentState!.validate()) return;

    final username = _usernameController.text.trim().toLowerCase();

    if (!_usernameAvailable) {
      setState(
          () => _errorMessage = 'Escolha um ID de usuário disponível.');
      return;
    }

    if (_birthDate == null) {
      setState(() => _errorMessage = 'Informe sua data de nascimento.');
      return;
    }
    if (!_isBirthDateValid) {
      setState(() => _errorMessage =
          'Você precisa ter pelo menos 16 anos para se cadastrar');
      return;
    }
    if (!_acceptedTerms) {
      setState(() => _errorMessage =
          'Você precisa aceitar os Termos de Serviço e a Política de Privacidade.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final credential =
          await FirebaseAuth.instance.createUserWithEmailAndPassword(
        email: _emailController.text.trim(),
        password: _passwordController.text.trim(),
      );

      final user = credential.user!;

      // Não define displayName aqui de propósito: displayName é o nome
      // de exibição escolhido pelo usuário (definido depois, nas
      // configurações). Se copiássemos o username para cá, o ranking e
      // outras telas passariam a mostrar o ID no lugar do nome mesmo
      // quando o usuário nunca escolheu um nome de fato.

      // E-mail e data de nascimento vão para a área PRIVADA (só o dono e
      // administradores leem). users_xp é público para todo usuário logado.
      // users_xp + reserva do ID no MESMO batch: se alguém pegou o ID nesse
      // meio tempo, o batch inteiro falha e nada fica pela metade.
      final batch = FirebaseFirestore.instance.batch();
      UsernameService.reserve(batch, username, user.uid);
      batch.set(
          FirebaseFirestore.instance.collection('users_xp').doc(user.uid), {
        'uid': user.uid,
        'username': username,
        'acceptedTermsAt': FieldValue.serverTimestamp(),
        'totalXp': 0,
        'level': 1,
        'totalSecondsOnline': 0,
        'createdAt': FieldValue.serverTimestamp(),
        'lastActivity': FieldValue.serverTimestamp(),
        'achievements': ['first_login'],
        'stats': {
          'articlesRead': 0,
          'articlesShared': 0,
          'commentsPosted': 0,
        },
      }, SetOptions(merge: true));

      try {
        await batch.commit();
      } on FirebaseException catch (e) {
        // ID tomado numa corrida (ou falha de rede): desfaz a conta de
        // login para o usuário poder tentar de novo com o mesmo e-mail.
        try {
          await user.delete();
        } catch (_) {}
        setState(() {
          _usernameAvailable = false;
          _usernameError = e.code == 'permission-denied'
              ? 'Este ID acabou de ser usado. Escolha outro.'
              : null;
          _errorMessage = e.code == 'permission-denied'
              ? 'Este ID acabou de ser usado. Escolha outro.'
              : 'Erro ao criar conta. Tente novamente.';
        });
        return;
      }

      // E-mail e data de nascimento (área PRIVADA) por último: se algo
      // acima falhar, não sobra perfil sem conta.
      await PrivateProfileService.instance.saveRegistrationData(
        email: user.email ?? '',
        birthDate: _birthDate!,
      );

      // Envia o e-mail de verificação (como o portal faz no cadastro). Conta
      // com e-mail NÃO verificado perde a senha quando o dono entra depois
      // pelo Google (o Firebase remove o provedor de senha por segurança);
      // verificada, mantém senha + Google na mesma conta. Falha de envio não
      // bloqueia o cadastro.
      try {
        await user.sendEmailVerification();
      } catch (_) {}

      if (mounted) {
        Navigator.pushReplacementNamed(context, AppRoutes.home);
      }
    } on FirebaseAuthException catch (e) {
      setState(() {
        switch (e.code) {
          case 'email-already-in-use':
            _errorMessage = 'Este e-mail já está cadastrado.';
            break;
          case 'weak-password':
            _errorMessage =
                'Senha muito fraca. Use pelo menos 6 caracteres.';
            break;
          case 'invalid-email':
            _errorMessage = 'Formato de e-mail inválido.';
            break;
          default:
            _errorMessage = 'Erro ao criar conta. Tente novamente.';
        }
      });
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.backgroundDark,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new_rounded,
              color: Colors.white, size: 20),
          onPressed: () => Navigator.pop(context),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(
              horizontal: 24.0, vertical: 8.0),
          child: FadeTransition(
            opacity: _formFadeAnim,
            child: SlideTransition(
              position: _formSlideAnim,
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    ShaderMask(
                      shaderCallback: (bounds) => const LinearGradient(
                        colors: [
                          Color(0xFFFF6D00),
                          Color(0xFFFFB74D),
                          Color(0xFFE65100)
                        ],
                      ).createShader(bounds),
                      child: const Text(
                        'CRIAR CONTA',
                        style: TextStyle(
                          fontSize: 28,
                          fontWeight: FontWeight.w900,
                          color: Colors.white,
                          letterSpacing: 3,
                        ),
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Cadastre-se para interagir e salvar notícias',
                      style: TextStyle(
                          color: Color(0xFF757575), fontSize: 13),
                    ),
                    const SizedBox(height: 32),
                    Container(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(24),
                        color: const Color(0xFF0A0A0A),
                        border: Border.all(
                          color: AppColors.primaryOrange.withOpacity(0.2),
                          width: 1,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color:
                                AppColors.primaryOrange.withOpacity(0.06),
                            blurRadius: 40,
                            offset: const Offset(0, 8),
                          ),
                        ],
                      ),
                      child: Stack(
                        children: [
                          Positioned(
                            top: 0,
                            left: 40,
                            right: 40,
                            child: AnimatedBuilder(
                              animation: _glowAnim,
                              builder: (_, __) => Container(
                                height: 1,
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: [
                                      Colors.transparent,
                                      AppColors.primaryOrange.withOpacity(
                                          0.7 * _glowAnim.value),
                                      Colors.transparent,
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                          Padding(
                            padding: const EdgeInsets.all(28.0),
                            child: Column(
                              crossAxisAlignment:
                                  CrossAxisAlignment.stretch,
                              children: [
                                _buildUsernameField(),
                                const SizedBox(height: 20),

                                _buildField(
                                  controller: _emailController,
                                  label: 'E-MAIL',
                                  hint: 'seu@email.com',
                                  icon: Icons.alternate_email_rounded,
                                  keyboardType: TextInputType.emailAddress,
                                  validator: (v) {
                                    if (v == null || v.isEmpty)
                                      return 'Informe seu e-mail';
                                    if (!v.contains('@'))
                                      return 'E-mail inválido';
                                    return null;
                                  },
                                ),
                                const SizedBox(height: 20),

                                _buildBirthDateField(),
                                const SizedBox(height: 20),

                                _buildField(
                                  controller: _passwordController,
                                  label: 'SENHA',
                                  hint: '••••••••',
                                  icon: Icons.lock_outline_rounded,
                                  obscureText: _obscurePassword,
                                  suffixIcon: IconButton(
                                    icon: Icon(
                                      _obscurePassword
                                          ? Icons.visibility_off_outlined
                                          : Icons.visibility_outlined,
                                      color: const Color(0xFF616161),
                                      size: 20,
                                    ),
                                    onPressed: () => setState(() =>
                                        _obscurePassword =
                                            !_obscurePassword),
                                  ),
                                  validator: (v) {
                                    if (v == null || v.isEmpty)
                                      return 'Informe uma senha';
                                    if (v.length < 6)
                                      return 'Mínimo 6 caracteres';
                                    return null;
                                  },
                                ),
                                const SizedBox(height: 20),

                                Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.start,
                                  children: [
                                    _buildField(
                                      controller: _confirmPasswordController,
                                      label: 'CONFIRMAR SENHA',
                                      hint: '••••••••',
                                      icon: Icons.lock_reset_rounded,
                                      obscureText: _obscureConfirm,
                                      errorText: _passwordsMismatch
                                          ? 'As senhas não coincidem'
                                          : null,
                                      suffixIcon: IconButton(
                                        icon: Icon(
                                          _obscureConfirm
                                              ? Icons.visibility_off_outlined
                                              : Icons.visibility_outlined,
                                          color: const Color(0xFF616161),
                                          size: 20,
                                        ),
                                        onPressed: () => setState(() =>
                                            _obscureConfirm = !_obscureConfirm),
                                      ),
                                      validator: (v) {
                                        if (v != _passwordController.text)
                                          return 'As senhas não coincidem';
                                        return null;
                                      },
                                    ),
                                    if (_passwordsMatch)
                                      const Padding(
                                        padding:
                                            EdgeInsets.only(top: 6, left: 4),
                                        child: Row(
                                          children: [
                                            Icon(Icons.check_circle_rounded,
                                                color: Color(0xFF4CAF50),
                                                size: 14),
                                            SizedBox(width: 6),
                                            Text(
                                              'As senhas coincidem',
                                              style: TextStyle(
                                                color: Color(0xFF4CAF50),
                                                fontSize: 11,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                  ],
                                ),
                                const SizedBox(height: 20),

                                _buildTermsCheckbox(),
                                const SizedBox(height: 24),

                                AnimatedSwitcher(
                                  duration: const Duration(milliseconds: 220),
                                  transitionBuilder: (child, animation) =>
                                      FadeTransition(
                                    opacity: animation,
                                    child: SizeTransition(
                                      sizeFactor: animation,
                                      axisAlignment: -1,
                                      child: SlideTransition(
                                        position: Tween<Offset>(
                                          begin: const Offset(0, -0.15),
                                          end: Offset.zero,
                                        ).animate(animation),
                                        child: child,
                                      ),
                                    ),
                                  ),
                                  child: _errorMessage != null
                                      ? Padding(
                                          key: ValueKey(_errorMessage),
                                          padding:
                                              const EdgeInsets.only(bottom: 16),
                                          child: _buildErrorBanner(_errorMessage!),
                                        )
                                      : const SizedBox.shrink(
                                          key: ValueKey('no-error')),
                                ),

                                _buildSubmitButton(),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 24),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Text(
                          'Já tem uma conta?',
                          style: TextStyle(
                              color: Color(0xFF757575), fontSize: 13),
                        ),
                        TextButton(
                          style: TextButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 8),
                            minimumSize: Size.zero,
                            tapTargetSize:
                                MaterialTapTargetSize.shrinkWrap,
                          ),
                          onPressed: () => Navigator.pop(context),
                          child: const Text(
                            'Entrar',
                            style: TextStyle(
                              color: AppColors.primaryOrange,
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildBirthDateField() {
    final hasDate = _birthDate != null;
    final showUnderageWarning = hasDate && !_isBirthDateValid;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'DATA DE NASCIMENTO',
          style: TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w700,
            color: Color(0xFF757575),
            letterSpacing: 2.5,
          ),
        ),
        const SizedBox(height: 8),
        InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: _pickBirthDate,
          child: Container(
            padding:
                const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
            decoration: BoxDecoration(
              color: const Color(0xFF141414),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: showUnderageWarning
                    ? AppColors.emergencyRed.withOpacity(0.6)
                    : const Color(0xFF212121),
              ),
            ),
            child: Row(
              children: [
                const Icon(Icons.cake_outlined,
                    color: AppColors.primaryOrange, size: 20),
                const SizedBox(width: 12),
                Text(
                  hasDate ? _formatDate(_birthDate!) : 'DD/MM/AAAA',
                  style: TextStyle(
                    color: hasDate ? Colors.white : const Color(0xFF424242),
                    fontSize: 15,
                  ),
                ),
                const Spacer(),
                const Icon(Icons.calendar_month_rounded,
                    color: Color(0xFF616161), size: 20),
              ],
            ),
          ),
        ),
        if (showUnderageWarning)
          const Padding(
            padding: EdgeInsets.only(top: 6, left: 4),
            child: Text(
              'Você precisa ter pelo menos 16 anos para se cadastrar',
              style: TextStyle(
                color: AppColors.emergencyRed,
                fontSize: 11,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildTermsCheckbox() {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        GestureDetector(
          onTap: () {
            setState(() => _acceptedTerms = !_acceptedTerms);
            _revalidate();
          },
          child: Padding(
            padding: const EdgeInsets.only(top: 2, right: 10),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              width: 20,
              height: 20,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(5),
                color: _acceptedTerms
                    ? AppColors.primaryOrange
                    : Colors.transparent,
                border: Border.all(
                  color: _acceptedTerms
                      ? AppColors.primaryOrange
                      : const Color(0xFF424242),
                  width: 1.5,
                ),
              ),
              child: _acceptedTerms
                  ? const Icon(Icons.check_rounded,
                      size: 15, color: Colors.white)
                  : null,
            ),
          ),
        ),
        Expanded(
          child: GestureDetector(
            onTap: () {
              setState(() => _acceptedTerms = !_acceptedTerms);
              _revalidate();
            },
            behavior: HitTestBehavior.translucent,
            child: RichText(
              text: TextSpan(
                style: const TextStyle(
                  color: Color(0xFFB0B0B0),
                  fontSize: 12.5,
                  height: 1.4,
                ),
                children: [
                  const TextSpan(text: 'Concordo com os '),
                  TextSpan(
                    text: 'Termos de Serviço',
                    style: const TextStyle(
                      color: AppColors.primaryOrange,
                      fontWeight: FontWeight.w700,
                      decoration: TextDecoration.underline,
                      decorationColor: AppColors.primaryOrange,
                    ),
                    recognizer: TapGestureRecognizer()
                      ..onTap = () => _openUrl(_termsUrl),
                  ),
                  const TextSpan(text: ' e a '),
                  TextSpan(
                    text: 'Política de Privacidade',
                    style: const TextStyle(
                      color: AppColors.primaryOrange,
                      fontWeight: FontWeight.w700,
                      decoration: TextDecoration.underline,
                      decorationColor: AppColors.primaryOrange,
                    ),
                    recognizer: TapGestureRecognizer()
                      ..onTap = () => _openUrl(_privacyUrl),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildSubmitButton() {
    final enabled = _canSubmit && !_isLoading;

    return AnimatedBuilder(
      animation: _glowAnim,
      builder: (_, __) => AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        height: 56,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          gradient: enabled
              ? const LinearGradient(
                  colors: [
                    Color(0xFFBF360C),
                    Color(0xFFE65100),
                    Color(0xFFF57C00)
                  ],
                  begin: Alignment.centerLeft,
                  end: Alignment.centerRight,
                )
              : const LinearGradient(
                  colors: [Color(0xFF2A2A2A), Color(0xFF232323)],
                  begin: Alignment.centerLeft,
                  end: Alignment.centerRight,
                ),
          boxShadow: enabled
              ? [
                  BoxShadow(
                    color: AppColors.primaryOrange
                        .withOpacity(0.4 * _glowAnim.value),
                    blurRadius: 24,
                    offset: const Offset(0, 4),
                  ),
                ]
              : [],
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: enabled ? _handleRegister : null,
            splashColor: Colors.white.withOpacity(0.1),
            child: Center(
              child: _isLoading
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        valueColor: AlwaysStoppedAnimation(Colors.white),
                      ),
                    )
                  : Text(
                      'CRIAR CONTA',
                      style: TextStyle(
                        color: enabled
                            ? Colors.white
                            : const Color(0xFF6E6E6E),
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 3,
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildUsernameField() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'SEU ID DE USUÁRIO',
          style: TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w700,
            color: Color(0xFF757575),
            letterSpacing: 2.5,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'Será usado para te identificar nos comentários e no ranking.',
          style: TextStyle(
            fontSize: 11,
            color: Colors.white.withOpacity(0.3),
          ),
        ),
        const SizedBox(height: 8),
        TextFormField(
          controller: _usernameController,
          style: const TextStyle(color: Colors.white, fontSize: 15),
          inputFormatters: [
            FilteringTextInputFormatter.allow(
                RegExp(r'[a-zA-Z0-9_]')),
            TextInputFormatter.withFunction((old, newVal) {
              return newVal.copyWith(
                text: newVal.text.toLowerCase(),
                selection: newVal.selection,
              );
            }),
          ],
          decoration: InputDecoration(
            hintText: 'ex: Joãozinho123',
            hintStyle: const TextStyle(
                color: Color(0xFF424242), fontSize: 15),
            prefixText: '@',
            prefixStyle: const TextStyle(
              color: AppColors.primaryOrange,
              fontSize: 15,
              fontWeight: FontWeight.w700,
            ),
            prefixIcon: const Icon(
              Icons.tag_rounded,
              color: AppColors.primaryOrange,
              size: 20,
            ),
            suffixIcon: _buildUsernameSuffix(),
            filled: true,
            fillColor: const Color(0xFF141414),
            contentPadding: const EdgeInsets.symmetric(
                horizontal: 16, vertical: 18),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide:
                  const BorderSide(color: Color(0xFF212121)),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: BorderSide(
                color: _usernameError != null
                    ? AppColors.emergencyRed.withOpacity(0.5)
                    : _usernameAvailable &&
                            _usernameController.text.length >= 3
                        ? const Color(0xFF2E7D32).withOpacity(0.6)
                        : const Color(0xFF212121),
              ),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: BorderSide(
                color: _usernameError != null
                    ? AppColors.emergencyRed
                    : AppColors.primaryOrange,
                width: 1.5,
              ),
            ),
            errorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(
                  color: AppColors.emergencyRed, width: 1.5),
            ),
            focusedErrorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(
                  color: AppColors.emergencyRed, width: 1.5),
            ),
            errorStyle: const TextStyle(
                color: AppColors.emergencyRed, fontSize: 11),
          ),
          validator: (v) {
            if (v == null || v.isEmpty) return 'Crie seu ID';
            if (v.length < 3) return 'Mínimo 3 caracteres';
            if (v.length > 20) return 'Máximo 20 caracteres';
            if (!RegExp(r'^[a-z0-9_]+$').hasMatch(v)) {
              return 'Apenas letras, números e _';
            }
            if (_usernameError != null) return _usernameError;
            if (!_usernameAvailable) return 'Verificando disponibilidade...';
            return null;
          },
        ),
        if (_usernameController.text.length >= 3)
          Padding(
            padding: const EdgeInsets.only(top: 6, left: 4),
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 250),
              child: _checkingUsername
                  ? Row(
                      key: const ValueKey('checking'),
                      children: [
                        SizedBox(
                          width: 12,
                          height: 12,
                          child: CircularProgressIndicator(
                            strokeWidth: 1.5,
                            color: Colors.white.withOpacity(0.4),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          'Verificando...',
                          style: TextStyle(
                            color: Colors.white.withOpacity(0.4),
                            fontSize: 11,
                          ),
                        ),
                      ],
                    )
                  : _usernameAvailable
                      ? Row(
                          key: const ValueKey('available'),
                          children: const [
                            Icon(Icons.check_circle_rounded,
                                color: Color(0xFF4CAF50), size: 14),
                            SizedBox(width: 6),
                            Text(
                              'ID disponível!',
                              style: TextStyle(
                                color: Color(0xFF4CAF50),
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        )
                      : _usernameError != null
                          ? Row(
                              key: const ValueKey('unavailable'),
                              children: [
                                const Icon(
                                    Icons.cancel_rounded,
                                    color: AppColors.emergencyRed,
                                    size: 14),
                                const SizedBox(width: 6),
                                Text(
                                  _usernameError!,
                                  style: const TextStyle(
                                    color: AppColors.emergencyRed,
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ],
                            )
                          : const SizedBox.shrink(),
            ),
          ),
      ],
    );
  }

  Widget _buildField({
    required TextEditingController controller,
    required String label,
    required String hint,
    required IconData icon,
    TextInputType keyboardType = TextInputType.text,
    bool obscureText = false,
    Widget? suffixIcon,
    String? errorText,
    String? Function(String?)? validator,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w700,
            color: Color(0xFF757575),
            letterSpacing: 2.5,
          ),
        ),
        const SizedBox(height: 8),
        TextFormField(
          controller: controller,
          keyboardType: keyboardType,
          obscureText: obscureText,
          style: const TextStyle(color: Colors.white, fontSize: 15),
          decoration: InputDecoration(
            hintText: hint,
            hintStyle: const TextStyle(
                color: Color(0xFF424242), fontSize: 15),
            prefixIcon:
                Icon(icon, color: AppColors.primaryOrange, size: 20),
            suffixIcon: suffixIcon,
            errorText: errorText,
            filled: true,
            fillColor: const Color(0xFF141414),
            contentPadding: const EdgeInsets.symmetric(
                horizontal: 16, vertical: 18),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide:
                  const BorderSide(color: Color(0xFF212121)),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide:
                  const BorderSide(color: Color(0xFF212121)),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(
                  color: AppColors.primaryOrange, width: 1.5),
            ),
            errorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(
                  color: AppColors.emergencyRed, width: 1.5),
            ),
            focusedErrorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(14),
              borderSide: const BorderSide(
                  color: AppColors.emergencyRed, width: 1.5),
            ),
            errorStyle: const TextStyle(
                color: AppColors.emergencyRed, fontSize: 11),
          ),
          validator: validator,
        ),
      ],
    );
  }

  Widget _buildErrorBanner(String message) {
    return Container(
      padding:
          const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: AppColors.emergencyRed.withOpacity(0.1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
            color: AppColors.emergencyRed.withOpacity(0.4), width: 1),
      ),
      child: Row(
        children: [
          const Icon(Icons.warning_amber_rounded,
              color: AppColors.emergencyRed, size: 18),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                color: AppColors.emergencyRed,
                fontSize: 12.5,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ],
      ),
    );
  }

  // ── Novo: Método adicionado para resolver o sufixo do ID ─────────
  Widget? _buildUsernameSuffix() {
    if (_usernameController.text.length < 3) return null;
    if (_checkingUsername) {
      return const Padding(
        padding: EdgeInsets.all(12.0),
        child: SizedBox(
          width: 16,
          height: 16,
          child: CircularProgressIndicator(
            strokeWidth: 2,
            color: AppColors.primaryOrange,
          ),
        ),
      );
    }
    if (_usernameAvailable) {
      return const Icon(
        Icons.check_circle_rounded,
        color: Color(0xFF4CAF50),
        size: 20,
      );
    }
    if (_usernameError != null) {
      return const Icon(
        Icons.cancel_rounded,
        color: AppColors.emergencyRed,
        size: 20,
      );
    }
    return null;
  }
}
