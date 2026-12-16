# The crab asks one of Claude's questions: buttons for the choices, and a box to type your own answer.
# Reads JSON on stdin: { "chat": "...", "count": "1 of 1", "question": "...", "multi": false,
#   "options": [ { "label": "...", "about": "..." } ], "returnTo": ["claude"], "ring": true, "frames": [ [[x,y,"#rrggbb"],...], [...] ] }.
# Prints the answer as base64 of its UTF-8, "again:<base64 of what is typed>" when it needs reopening,
# and nothing if the window is closed, so Claude asks in the chat.

$ErrorActionPreference = 'Stop'
$clock = [System.Diagnostics.Stopwatch]::StartNew()
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Name Win -Namespace CrabGrill -MemberDefinition @'
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);
'@

# Questions from chats that ask together sit one above another.
$slot = 0
$held = $null
for ($i = 0; $i -lt 4; $i++) {
  $m = New-Object System.Threading.Mutex($false, "Local\CrabCrewGrill$i")
  try { $isMine = $m.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $isMine = $true }
  if ($isMine) { $slot = $i; $held = $m; break }
  $m.Dispose()
}

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True"
        ShowInTaskbar="False" ShowActivated="False" Width="530" SizeToContent="Height">
  <StackPanel Orientation="Horizontal">
    <Canvas x:Name="Crab" Width="96" Height="64" VerticalAlignment="Bottom" SnapsToDevicePixels="True"/>
    <Border Margin="6,0,0,6" Width="420" Padding="14,12" CornerRadius="10"
            Background="#FFF6EE" BorderBrush="#D97757" BorderThickness="2">
      <StackPanel>
        <DockPanel>
          <Button x:Name="Close" DockPanel.Dock="Right" Content="&#x2715;" Background="Transparent" BorderThickness="0"
                  Foreground="#8A6A58" Cursor="Hand" ToolTip="Answer in Claude instead"/>
          <TextBlock x:Name="Head" FontFamily="Segoe UI" FontSize="12" FontWeight="SemiBold" Foreground="#B9582F"
                     TextTrimming="CharacterEllipsis"/>
        </DockPanel>
        <ScrollViewer MaxHeight="150" VerticalScrollBarVisibility="Auto" Margin="0,5,0,8">
          <TextBlock x:Name="Question" FontFamily="Segoe UI" FontSize="14" FontWeight="SemiBold" Foreground="#2B1D18" TextWrapping="Wrap"/>
        </ScrollViewer>
        <ScrollViewer MaxHeight="260" VerticalScrollBarVisibility="Auto">
          <StackPanel x:Name="Options"/>
        </ScrollViewer>
        <DockPanel Margin="0,4,0,0">
          <Button x:Name="Send" DockPanel.Dock="Right" Content="Send" Padding="16,5" Margin="8,0,0,0" Cursor="Hand"
                  Background="#D97757" Foreground="#FFFFFF" BorderBrush="#D97757" FontFamily="Segoe UI" FontWeight="SemiBold"/>
          <TextBox x:Name="Own" FontFamily="Segoe UI" FontSize="13" Padding="6,4" TextWrapping="Wrap" MaxHeight="70"
                   ToolTip="Or type your own answer"/>
        </DockPanel>
      </StackPanel>
    </Border>
  </StackPanel>
</Window>
'@
$window = [System.Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$canvas = $window.FindName('Crab')
$own = $window.FindName('Own')
$window.FindName('Head').Text = 'Claude asks - ' + [string]$data.chat + ' - ' + [string]$data.count
$window.FindName('Question').Text = [string]$data.question
[System.Windows.Media.RenderOptions]::SetEdgeMode($canvas, 'Aliased')

$script:answer = ''
$script:again = $false
$own.Text = [string]$data.draft
function Send-Answer([string]$text) {
  if (-not $text.Trim()) { return }
  $script:answer = $text.Trim()
  $window.Close()
}

# One button per choice; when several may be picked, one tick box per choice and Send.
$list = $window.FindName('Options')
$boxes = @()
foreach ($o in $data.options) {
  $words = New-Object System.Windows.Controls.TextBlock
  $words.TextWrapping = 'Wrap'
  $words.FontFamily = 'Segoe UI'
  $words.FontSize = 13
  $words.Foreground = '#2B1D18'
  $name = New-Object System.Windows.Documents.Run ([string]$o.label)
  $name.FontWeight = 'SemiBold'
  $words.Inlines.Add($name)
  if ($o.about) {
    $more = New-Object System.Windows.Documents.Run (' - ' + [string]$o.about)
    $more.Foreground = '#5E3B26'
    $words.Inlines.Add($more)
  }
  if ($data.multi) {
    $c = New-Object System.Windows.Controls.CheckBox
    $boxes += $c
  } else {
    $c = New-Object System.Windows.Controls.Button
    $c.Background = '#FFFFFF'
    $c.BorderBrush = '#E7C3AE'
    $c.HorizontalContentAlignment = 'Left'
    $c.Padding = '10,6'
    $c.Add_Click({ param($sender) Send-Answer ([string]$sender.Tag) })
  }
  $c.Content = $words
  $c.Tag = [string]$o.label
  $c.Cursor = 'Hand'
  $c.Margin = '0,0,0,6'
  [void]$list.Children.Add($c)
}

$send = {
  $picked = @($boxes | Where-Object { $_.IsChecked } | ForEach-Object { [string]$_.Tag })
  if ($own.Text.Trim()) { $picked += $own.Text.Trim() }
  Send-Answer ($picked -join ', ')
}
$window.FindName('Send').Add_Click($send)
$own.Add_KeyDown({ param($sender, $e) if ($e.Key -eq 'Return') { $e.Handled = $true; & $send } })
$window.FindName('Close').Add_Click({ $window.Close() })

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

# The bottom right corner of the screen the mouse is on. It grows with the question, so place it once drawn.
$area = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea
$unit = [System.Windows.SystemParameters]::PrimaryScreenWidth / [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
$place = {
  $window.Left = $area.Right * $unit - $window.ActualWidth - 8
  $window.Top = [Math]::Max($area.Top * $unit, $area.Bottom * $unit - $window.ActualHeight - 8 - ($slot * 200))
}
$window.Add_SizeChanged($place)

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
  # CRAB_SHOT saves a picture of the window, for checking the drawing. It never answers.
  if ($env:CRAB_SHOT -and $script:ticks -eq 3) {
    $shot = New-Object System.Windows.Media.Imaging.RenderTargetBitmap([int]$window.ActualWidth, [int]$window.ActualHeight, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
    $shot.Render($window.Content)
    $png = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
    $png.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($shot))
    $file = [System.IO.File]::Create($env:CRAB_SHOT)
    $png.Save($file)
    $file.Close()
    $window.Close()
  }
  # Nine minutes in: hand back what is typed and be opened again, before the run is cut off.
  if ($clock.Elapsed.TotalSeconds -ge 540) {
    $script:again = $true
    $window.Close()
  }
  # Back at Claude: close without answering, so its own dialog asks right there.
  if ($data.returnTo) {
    $h = [CrabGrill.Win]::GetForegroundWindow()
    $front = [uint32]0
    [void][CrabGrill.Win]::GetWindowThreadProcessId($h, [ref]$front)
    $name = (Get-Process -Id $front -ErrorAction SilentlyContinue).ProcessName
    if ($front -ne $PID -and $data.returnTo -contains $name -and -not [CrabGrill.Win]::IsIconic($h)) { $window.Close() }
  }
})
$timer.Start()

if ($data.ring) {
  $bell = New-Object System.Media.SoundPlayer (Join-Path $PSScriptRoot '..\sounds\done.wav')
  $bell.Play()
}
[void]$window.ShowDialog()
$timer.Stop()
if ($held) { $held.ReleaseMutex() }
function ConvertTo-Base64([string]$text) { [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text)) }
if ($script:answer) {
  [Console]::Out.WriteLine((ConvertTo-Base64 $script:answer))
} elseif ($script:again) {
  [Console]::Out.WriteLine('again:' + (ConvertTo-Base64 $own.Text))
}
