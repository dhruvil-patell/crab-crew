# The "queue a message" box, shared by queue.ps1 (its own process) and crawl.ps1 (inside the
# screen crab's process, where WPF is already warm so it opens at once).
#   New-QueueBox 'Chat name'      builds the box hidden; do this ahead of time (one box per process)
#   $text = Show-QueueBox $Native shows it with a glide-in and returns what was typed ('' if cancelled)
# $Native is any type with static keybd_event and SetForegroundWindow (see the callers).

$script:QueueXaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True"
        ShowInTaskbar="False" Width="460" Height="240" Opacity="0" UseLayoutRounding="True"
        TextOptions.TextFormattingMode="Display">
  <Window.Resources>
    <Style x:Key="Pill" TargetType="Button">
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="FontFamily" Value="Segoe UI"/>
      <Setter Property="FontSize" Value="13"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Bd" CornerRadius="8" Padding="{TemplateBinding Padding}"
                    Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}"
                    BorderThickness="1">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="Bd" Property="Opacity" Value="0.86"/></Trigger>
              <Trigger Property="IsPressed" Value="True"><Setter TargetName="Bd" Property="Opacity" Value="0.7"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>
  <Grid Margin="14">
    <Border x:Name="Card" CornerRadius="14" Padding="16,13" Background="#FFFAF5" BorderBrush="#EBC9B8"
            BorderThickness="1" RenderTransformOrigin="0.5,0.5">
      <Border.Effect>
        <DropShadowEffect BlurRadius="22" ShadowDepth="4" Direction="270" Opacity="0.28" Color="#7A3A22"/>
      </Border.Effect>
      <Border.RenderTransform>
        <TransformGroup>
          <ScaleTransform x:Name="Grow" ScaleX="0.96" ScaleY="0.96"/>
          <TranslateTransform x:Name="Rise" Y="14"/>
        </TransformGroup>
      </Border.RenderTransform>
      <StackPanel>
        <DockPanel>
          <Ellipse Width="9" Height="9" Fill="#D97757" Margin="0,0,8,0" VerticalAlignment="Center"/>
          <TextBlock x:Name="Head" FontFamily="Segoe UI" FontSize="13" FontWeight="SemiBold" Foreground="#8F4630"
                     TextTrimming="CharacterEllipsis" VerticalAlignment="Center"/>
        </DockPanel>
        <TextBlock Text="Sent as soon as the chat is free." FontFamily="Segoe UI" FontSize="11"
                   Foreground="#9A8F88" Margin="17,1,0,0"/>
        <Border Margin="0,10,0,12" CornerRadius="9" Background="#FFFFFF" BorderBrush="#E8D5CA" BorderThickness="1">
          <TextBox x:Name="Box" Height="80" Padding="8,7" AcceptsReturn="True" TextWrapping="Wrap"
                   VerticalScrollBarVisibility="Auto" FontFamily="Segoe UI" FontSize="13.5" BorderThickness="0"
                   Background="Transparent" Foreground="#2B1D18" CaretBrush="#D97757"/>
        </Border>
        <DockPanel LastChildFill="False">
          <TextBlock Text="Ctrl+Enter to queue  -  Esc to cancel" DockPanel.Dock="Left" VerticalAlignment="Center"
                     FontFamily="Segoe UI" FontSize="11" Foreground="#9A8F88"/>
          <Button x:Name="Go" Style="{StaticResource Pill}" Content="Queue it" DockPanel.Dock="Right"
                  Padding="18,6" Background="#D97757" Foreground="#FFFFFF" BorderBrush="#D97757" FontWeight="SemiBold"/>
          <Button x:Name="Cancel" Style="{StaticResource Pill}" Content="Cancel" DockPanel.Dock="Right"
                  Padding="13,6" Margin="0,0,8,0" Background="#FFFFFF" Foreground="#8C8781" BorderBrush="#DCCFC7"/>
        </DockPanel>
      </StackPanel>
    </Border>
  </Grid>
</Window>
'@

# Plain script-scope variables, not closures: the handlers run later and find them by name.
function New-QueueBox([string]$Chat) {
  [xml]$xaml = $script:QueueXaml
  $script:qbWindow = [System.Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
  $script:qbBox = $script:qbWindow.FindName('Box')
  $script:qbWindow.FindName('Head').Text = 'Queue for ' + $Chat
  # The window's handle is made now, unseen, so showing it later is only the glide-in.
  [void](New-Object System.Windows.Interop.WindowInteropHelper $script:qbWindow).EnsureHandle()

  $script:qbText = ''
  $script:qbClosing = $false
  # Fades out before closing, so it leaves as gently as it came.
  $script:qbLeave = {
    if ($script:qbClosing) { return }
    $script:qbClosing = $true
    $fade = New-Object System.Windows.Media.Animation.DoubleAnimation(0, [TimeSpan]::FromMilliseconds(110))
    $fade.Add_Completed({ $script:qbWindow.Close() })
    $script:qbWindow.BeginAnimation([System.Windows.UIElement]::OpacityProperty, $fade)
  }
  $script:qbSend = { $script:qbText = $script:qbBox.Text.Trim(); & $script:qbLeave }
  $script:qbWindow.FindName('Go').Add_Click({ & $script:qbSend })
  $script:qbWindow.FindName('Cancel').Add_Click({ & $script:qbLeave })
  $script:qbWindow.Add_PreviewKeyDown({
    if ($_.Key -eq 'Escape') { & $script:qbLeave }
    elseif ($_.Key -eq 'Return' -and ([System.Windows.Input.Keyboard]::Modifiers -band 'Control')) { $_.Handled = $true; & $script:qbSend }
  })
}

function Show-QueueBox([type]$Native) {
  # Placed on the screen the mouse is on, at the moment it is shown.
  $area = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea
  $unit = [System.Windows.SystemParameters]::PrimaryScreenWidth / [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
  $script:qbWindow.Left = $area.Right * $unit - $script:qbWindow.Width - 6
  $script:qbWindow.Top = $area.Bottom * $unit - $script:qbWindow.Height - 6
  $script:qbNative = $Native
  $script:qbWindow.Add_ContentRendered({
    if ($env:CRAB_TIME) { [Console]::Error.WriteLine('shown ' + [DateTime]::Now.ToString('ss.fff')) }
    # Opened from the background, a tap of Alt is what lets the box take the keyboard.
    $h = (New-Object System.Windows.Interop.WindowInteropHelper $script:qbWindow).Handle
    $script:qbNative::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
    $script:qbNative::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [void]$script:qbNative::SetForegroundWindow($h)
    [void]$script:qbWindow.Activate()
    [void]$script:qbBox.Focus()
    # Glide up, grow to size and fade in together.
    $ease = New-Object System.Windows.Media.Animation.CubicEase
    $ease.EasingMode = 'EaseOut'
    $span = [TimeSpan]::FromMilliseconds(190)
    $fadeIn = New-Object System.Windows.Media.Animation.DoubleAnimation(1, [TimeSpan]::FromMilliseconds(150))
    $script:qbWindow.BeginAnimation([System.Windows.UIElement]::OpacityProperty, $fadeIn)
    foreach ($pair in @(@('Rise', [System.Windows.Media.TranslateTransform]::YProperty, 0),
                        @('Grow', [System.Windows.Media.ScaleTransform]::ScaleXProperty, 1),
                        @('Grow', [System.Windows.Media.ScaleTransform]::ScaleYProperty, 1))) {
      $move = New-Object System.Windows.Media.Animation.DoubleAnimation($pair[2], $span)
      $move.EasingFunction = $ease
      $script:qbWindow.FindName($pair[0]).BeginAnimation($pair[1], $move)
    }
    # CRAB_TYPE fills the box and presses Queue, for testing.
    if ($env:CRAB_TYPE) { $script:qbBox.Text = $env:CRAB_TYPE; & $script:qbSend }
    # CRAB_CANCEL presses Cancel, for testing.
    if ($env:CRAB_CANCEL) { & $script:qbLeave }
  })
  [void]$script:qbWindow.ShowDialog()
  $script:qbText
}

# The text as ASCII-only JSON, so the console's old alphabet can't garble it.
function ConvertTo-AsciiJson([string]$Text) {
  $json = ConvertTo-Json -Compress -InputObject $Text
  [regex]::Replace($json, '[^\u0000-\u007f]', { param($m) '\u' + ([int][char]$m.Value).ToString('x4') })
}
