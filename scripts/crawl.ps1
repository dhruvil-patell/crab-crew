# A little crab that crawls in from the right edge of the screen, says what just
# finished, and crawls back out. Reads JSON on stdin:
# { "chat": "...", "text": "...", "outcome": "done" | "working" | "asks" | "failed", "ring": true, "frames": [ [[x,y,"#rrggbb"],...], [...] ] }.
# With "ring" it plays the finish bell as the words appear, and prints "rang".
# It never takes the keyboard. Click the crab or its words to open the chat
# (prints "open"), or the +to queue a message for the chat: the queue box opens right here, already
# built while the crab was talking, and what is typed is printed as: text "<json>". It stays while the mouse is on it.

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Name Win -Namespace Crab -MemberDefinition @'
[DllImport("user32.dll")] public static extern int GetWindowLong(System.IntPtr h, int i);
[DllImport("user32.dll")] public static extern int SetWindowLong(System.IntPtr h, int i, int v);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, int flags, System.UIntPtr extra);
'@
# The queue box lives in this same process, so it opens the instant the + is pressed.
. (Join-Path $PSScriptRoot 'queuebox.ps1')

# Crabs from chats that finish together sit one above another.
$slot = 0
$held = $null
for ($i = 0; $i -lt 4; $i++) {
  $m = New-Object System.Threading.Mutex($false, "Local\CrabCrewNotice$i")
  try { $isMine = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $isMine = $true }
  if ($isMine) { $slot = $i; $held = $m; break }
  $m.Dispose()
}

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True"
        ShowInTaskbar="False" ShowActivated="False" Width="440" Height="92" Cursor="Hand">
  <!-- Pinned to the right edge, so the words end the same distance from the screen however short they are. -->
  <StackPanel x:Name="Walker" Orientation="Horizontal" VerticalAlignment="Bottom" HorizontalAlignment="Right" Margin="0,0,14,0">
    <!-- Barely-there fill: without it a click between the crab's legs falls through to the window behind. -->
    <Canvas x:Name="Crab" Width="96" Height="64" VerticalAlignment="Bottom" SnapsToDevicePixels="True" Background="#01000000"/>
    <Border x:Name="Bubble" Margin="6,0,0,14" MaxWidth="312" Padding="12,8" CornerRadius="10" VerticalAlignment="Bottom"
            Background="#FFF6EE" BorderBrush="#D97757" BorderThickness="2" Visibility="Hidden" Cursor="Hand">
      <StackPanel>
        <StackPanel Orientation="Horizontal">
          <Grid Width="14" Height="14" Margin="0,0,5,0">
            <Ellipse x:Name="Dot"/>
            <Path x:Name="Mark" Stroke="White" StrokeThickness="1.8" StrokeStartLineCap="Round" StrokeEndLineCap="Round"/>
          </Grid>
          <TextBlock x:Name="Chat" FontFamily="Segoe UI" FontSize="12" FontWeight="SemiBold" MaxWidth="235"
                     TextTrimming="CharacterEllipsis"/>
          <Button x:Name="Queue" ToolTip="Queue a message for this chat" Width="22" Height="22" Margin="8,-3,0,0"
                  Cursor="Hand" Focusable="False">
            <Button.Template>
              <ControlTemplate TargetType="Button">
                <Grid>
                  <Ellipse x:Name="Disc" Fill="#FBE3D8" Stroke="#D97757" StrokeThickness="1.2"/>
                  <Path x:Name="Plus" Data="M 7,11 L 15,11 M 11,7 L 11,15" Stroke="#C4603F" StrokeThickness="1.9"
                        StrokeStartLineCap="Round" StrokeEndLineCap="Round"/>
                </Grid>
                <ControlTemplate.Triggers>
                  <Trigger Property="IsMouseOver" Value="True">
                    <Setter TargetName="Disc" Property="Fill" Value="#D97757"/>
                    <Setter TargetName="Plus" Property="Stroke" Value="#FFFFFF"/>
                  </Trigger>
                  <Trigger Property="IsPressed" Value="True">
                    <Setter TargetName="Disc" Property="Fill" Value="#B94F31"/>
                    <Setter TargetName="Plus" Property="Stroke" Value="#FFFFFF"/>
                  </Trigger>
                </ControlTemplate.Triggers>
              </ControlTemplate>
            </Button.Template>
          </Button>
        </StackPanel>
        <TextBlock x:Name="Words" FontFamily="Segoe UI" FontSize="13" Foreground="#2B1D18" TextWrapping="Wrap"
                   MaxHeight="36" TextTrimming="CharacterEllipsis"/>
      </StackPanel>
    </Border>
  </StackPanel>
</Window>
'@
$window = [System.Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$canvas = $window.FindName('Crab')
$bubble = $window.FindName('Bubble')
$look = switch ([string]$data.outcome) {
  'working' { @{ label = 'In progress'; color = '#3E66C2'; mark = 'M 4,7 L 4,7.1 M 7,7 L 7,7.1 M 10,7 L 10,7.1' } }
  'alert' { @{ label = [string]$data.label; color = '#B97A14'; mark = 'M 7,3.5 L 7,8 M 7,10.8 L 7,11' } }
  'asks' { @{ label = 'Needs you'; color = '#B97A14'; mark = 'M 7,3 L 7,8 M 7,11 L 7,11.1' } }
  'failed' { @{ label = 'Stopped'; color = '#C4473C'; mark = 'M 4,4 L 10,10 M 10,4 L 4,10' } }
  default { @{ label = 'Done'; color = '#2F7D55'; mark = 'M 3.5,7.5 L 6,10 L 10.5,4.5' } }
}
$brush = (New-Object System.Windows.Media.BrushConverter).ConvertFromString($look.color)
$window.FindName('Dot').Fill = $brush
$window.FindName('Mark').Data = [System.Windows.Media.Geometry]::Parse($look.mark)
$window.FindName('Chat').Foreground = $brush
$window.FindName('Chat').Text = $look.label + ' - ' + [string]$data.chat
$window.FindName('Words').Text = [string]$data.text
[System.Windows.Media.RenderOptions]::SetEdgeMode($canvas, 'Aliased')

# One frozen brush per color, shared by every pixel of that color.
$converter = New-Object System.Windows.Media.BrushConverter
$brushes = @{}
$frames = foreach ($pixels in $data.frames) {
  $layer = New-Object System.Windows.Controls.Canvas
  foreach ($p in $pixels) {
    $r = New-Object System.Windows.Shapes.Rectangle
    $r.Width = 4
    $r.Height = 4
    $color = [string]$p[2]
    if (-not $brushes.ContainsKey($color)) {
      $b = $converter.ConvertFromString($color)
      $b.Freeze()
      $brushes[$color] = $b
    }
    $r.Fill = $brushes[$color]
    [System.Windows.Controls.Canvas]::SetLeft($r, 4 * $p[0])
    [System.Windows.Controls.Canvas]::SetTop($r, 4 * $p[1])
    [void]$layer.Children.Add($r)
  }
  [void]$canvas.Children.Add($layer)
  $layer
}
$frames[1].Visibility = 'Hidden'

# The screen the mouse is on is the one being looked at. CRAB_POINT="x,y" picks one, for testing.
$point = [System.Windows.Forms.Cursor]::Position
if ($env:CRAB_POINT) {
  $xy = $env:CRAB_POINT -split ','
  $point = New-Object System.Drawing.Point([int]$xy[0], [int]$xy[1])
}
$area = [System.Windows.Forms.Screen]::FromPoint($point).WorkingArea
# Screens are measured in pixels; windows are placed in Windows' scaled units.
$unit = [System.Windows.SystemParameters]::PrimaryScreenWidth / [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
$window.Left = $area.Right * $unit - $window.Width
$window.Top = $area.Bottom * $unit - $window.Height - 8 - ($slot * $window.Height)

# The window stays put and the crab walks inside it, so it never spills onto the next screen.
$walker = New-Object System.Windows.Media.TranslateTransform
$walker.X = $window.Width
$window.FindName('Walker').RenderTransform = $walker

# Never take the keyboard from whatever is being typed in.
$window.Add_SourceInitialized({
  $h = (New-Object System.Windows.Interop.WindowInteropHelper $window).Handle
  $style = [Crab.Win]::GetWindowLong($h, -20)
  [void][Crab.Win]::SetWindowLong($h, -20, ($style -bor 0x08000000 -bor 0x80))
})
$script:action = ''
# The crab and its words both open the chat; the + asks to queue something. Left alone, it walks off.
$window.FindName('Queue').Add_Click({ $script:action = 'queue'; $window.Close() })
$window.Add_MouseLeftButtonUp({ $script:action = 'open'; $window.Close() })

$script:phase = 'in'
$script:ticks = 0
$script:flip = $false
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(30)
$timer.Add_Tick({
  $script:ticks++
  $isWalking = $script:phase -ne 'talk'
  # Legs swap as it walks; while it talks the props keep busy, more slowly.
  $beat = if ($isWalking) { 5 } else { 12 }
  $second = ([math]::Floor($script:ticks / $beat) % 2) -eq 1
  if ($second -ne $script:flip) {
    $script:flip = $second
    $frames[0].Visibility = if ($second) { 'Hidden' } else { 'Visible' }
    $frames[1].Visibility = if ($second) { 'Visible' } else { 'Hidden' }
  }

  if ($script:phase -eq 'in') {
    $walker.X = [math]::Max(0, $walker.X - 9)
    if ($walker.X -le 0) {
      $script:phase = 'talk'
      $script:ticks = 0
      $bubble.Visibility = 'Visible'
      # Build the queue box now, while the crab talks, so the + has nothing left to wait for.
      [void]$window.Dispatcher.BeginInvoke([System.Windows.Threading.DispatcherPriority]::ApplicationIdle, [Action]{
        if (-not $script:qbWindow) { New-QueueBox ([string]$data.chat) }
      })
      if ($data.ring) {
        # Play, not PlaySync: the crab keeps moving while the bell sounds.
        $script:bell = New-Object System.Media.SoundPlayer (Join-Path $PSScriptRoot '..\sounds\done.wav')
        $script:bell.Play()
        [Console]::Out.WriteLine('rang')
      }
    }
  } elseif ($script:phase -eq 'talk') {
    # Setting CRAB_SHOT saves a picture of the crab, for checking the drawing.
    if ($env:CRAB_SHOT -and $script:ticks -eq 5) {
      $shot = New-Object System.Windows.Media.Imaging.RenderTargetBitmap(440, 92, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
      $shot.Render($window.Content)
      $png = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
      $png.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($shot))
      $file = [System.IO.File]::Create($env:CRAB_SHOT)
      $png.Save($file)
      $file.Close()
    }
    # CRAB_QUEUE presses the + for itself after a moment, for testing.
    if ($env:CRAB_QUEUE -and $script:ticks -eq 25) {
      if ($env:CRAB_TIME) { [Console]::Error.WriteLine('click ' + [DateTime]::Now.ToString('ss.fff')) }
      $script:action = 'queue'
      $window.Close()
    }
    # Resting the mouse on the words keeps them there.
    if ($script:ticks -ge 230 -and -not $bubble.IsMouseOver) {
      $script:phase = 'out'
      $bubble.Visibility = 'Hidden'
    }
  } else {
    $walker.X += 9
    if ($walker.X -ge $window.Width) { $window.Close() }
  }
})
$timer.Start()
[void]$window.ShowDialog()
$timer.Stop()
if ($held) { $held.ReleaseMutex() }
if ($script:action -eq 'queue') {
  if (-not $script:qbWindow) { New-QueueBox ([string]$data.chat) }
  $typed = Show-QueueBox ([Crab.Win])
  if ($typed) { [Console]::Out.WriteLine('text ' + (ConvertTo-AsciiJson $typed)) }
} elseif ($script:action) { [Console]::Out.WriteLine($script:action) }
