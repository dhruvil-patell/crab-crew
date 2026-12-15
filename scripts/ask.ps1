# A small window in the corner of the screen that asks "may Claude do this?" with two buttons.
# Reads JSON on stdin: { "chat": "...", "tool": "Bash", "detail": "...", "ring": true, "frames": [ [[x,y,"#rrggbb"],...], [...] ] }.
# Prints "allow" or "deny" when a button is pressed, and nothing if the window is closed another way.
# It never takes the keyboard, so typing somewhere else isn't interrupted; only a click answers.

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Name Win -Namespace CrabAsk -MemberDefinition @'
[DllImport("user32.dll")] public static extern int GetWindowLong(System.IntPtr h, int i);
[DllImport("user32.dll")] public static extern int SetWindowLong(System.IntPtr h, int i, int v);
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);
'@

# Questions from chats that ask together sit one above another.
$slot = 0
$held = $null
for ($i = 0; $i -lt 4; $i++) {
  $m = New-Object System.Threading.Mutex($false, "Local\CrabCrewAsk$i")
  try { $isMine = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $isMine = $true }
  if ($isMine) { $slot = $i; $held = $m; break }
  $m.Dispose()
}

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True"
        ShowInTaskbar="False" ShowActivated="False" Width="470" Height="190">
  <StackPanel Orientation="Horizontal" VerticalAlignment="Bottom">
    <Canvas x:Name="Crab" Width="96" Height="64" VerticalAlignment="Bottom" SnapsToDevicePixels="True"/>
    <Border Margin="6,0,0,6" Width="360" Padding="12,10" CornerRadius="10" VerticalAlignment="Bottom"
            Background="#FFF6EE" BorderBrush="#E0A33B" BorderThickness="2">
      <StackPanel>
        <TextBlock x:Name="Head" FontFamily="Segoe UI" FontSize="12" FontWeight="SemiBold" Foreground="#B97A14"
                   TextTrimming="CharacterEllipsis"/>
        <TextBlock x:Name="Tool" FontFamily="Segoe UI" FontSize="14" FontWeight="SemiBold" Foreground="#2B1D18" Margin="0,3,0,0"/>
        <TextBlock x:Name="Detail" FontFamily="Consolas" FontSize="12" Foreground="#5E3B26" TextWrapping="Wrap"
                   MaxHeight="54" TextTrimming="CharacterEllipsis" Margin="0,3,0,8"/>
        <StackPanel Orientation="Horizontal" HorizontalAlignment="Right">
          <Button x:Name="No" Content="Don't allow" Padding="14,5" Margin="0,0,8,0" Cursor="Hand"
                  Background="#FFFFFF" Foreground="#C4473C" BorderBrush="#C4473C" BorderThickness="1.5"
                  FontFamily="Segoe UI" FontSize="13" FontWeight="SemiBold"/>
          <Button x:Name="Yes" Content="Allow" Padding="18,5" Cursor="Hand"
                  Background="#2F7D55" Foreground="#FFFFFF" BorderBrush="#2F7D55" BorderThickness="1.5"
                  FontFamily="Segoe UI" FontSize="13" FontWeight="SemiBold"/>
        </StackPanel>
      </StackPanel>
    </Border>
  </StackPanel>
</Window>
'@
$window = [System.Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$canvas = $window.FindName('Crab')
$window.FindName('Head').Text = 'Claude needs permission - ' + [string]$data.chat
$window.FindName('Tool').Text = [string]$data.tool
$window.FindName('Detail').Text = [string]$data.detail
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
if ($frames.Count -gt 1) { $frames[1].Visibility = 'Hidden' }

# The screen the mouse is on is the one being looked at. CRAB_POINT="x,y" picks one, for testing.
$point = [System.Windows.Forms.Cursor]::Position
if ($env:CRAB_POINT) {
  $xy = $env:CRAB_POINT -split ','
  $point = New-Object System.Drawing.Point([int]$xy[0], [int]$xy[1])
}
$area = [System.Windows.Forms.Screen]::FromPoint($point).WorkingArea
# Screens are measured in pixels; windows are placed in Windows' scaled units.
$unit = [System.Windows.SystemParameters]::PrimaryScreenWidth / [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
$window.Left = $area.Right * $unit - $window.Width - 8
$window.Top = $area.Bottom * $unit - $window.Height - 8 - ($slot * $window.Height)

# Never take the keyboard from whatever is being typed in.
$window.Add_SourceInitialized({
  $h = (New-Object System.Windows.Interop.WindowInteropHelper $window).Handle
  $style = [CrabAsk.Win]::GetWindowLong($h, -20)
  [void][CrabAsk.Win]::SetWindowLong($h, -20, ($style -bor 0x08000000 -bor 0x80))
})

$script:answer = ''
$window.FindName('Yes').Add_Click({ $script:answer = 'allow'; $window.Close() })
$window.FindName('No').Add_Click({ $script:answer = 'deny'; $window.Close() })

# The crab's props take turns while it waits, every 400 ms: no busy redrawing.
$script:ticks = 0
$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(400)
$timer.Add_Tick({
  $script:ticks++
  if ($frames.Count -gt 1) {
    $second = ($script:ticks % 2) -eq 1
    $frames[0].Visibility = if ($second) { 'Hidden' } else { 'Visible' }
    $frames[1].Visibility = if ($second) { 'Visible' } else { 'Hidden' }
  }
  # CRAB_SHOT saves a picture of the window, for checking the drawing. Nothing but a click answers.
  if ($env:CRAB_SHOT -and $script:ticks -eq 3) {
    $shot = New-Object System.Windows.Media.Imaging.RenderTargetBitmap(470, 190, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
    $shot.Render($window.Content)
    $png = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
    $png.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($shot))
    $file = [System.IO.File]::Create($env:CRAB_SHOT)
    $png.Save($file)
    $file.Close()
  }
  # Back at Claude: close without answering, so the normal dialog asks right there.
  if ($data.returnTo) {
    $h = [CrabAsk.Win]::GetForegroundWindow()
    $front = [uint32]0
    [void][CrabAsk.Win]::GetWindowThreadProcessId($h, [ref]$front)
    $name = (Get-Process -Id $front -ErrorAction SilentlyContinue).ProcessName
    if ($front -ne $PID -and $data.returnTo -contains $name -and -not [CrabAsk.Win]::IsIconic($h)) { $window.Close() }
  }
})
$timer.Start()

if ($data.ring) {
  # Play, not PlaySync: the window shows while the bell sounds.
  $bell = New-Object System.Media.SoundPlayer (Join-Path $PSScriptRoot '..\sounds\done.wav')
  $bell.Play()
}
[void]$window.ShowDialog()
$timer.Stop()
if ($held) { $held.ReleaseMutex() }
[Console]::Out.WriteLine($script:answer)
