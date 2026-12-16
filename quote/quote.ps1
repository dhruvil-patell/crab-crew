# The crab brings one motivational quote a day. A program of its own: Windows Task Scheduler runs
# it, Claude never loads it, so it costs no tokens. The window stays until it is dismissed.
#   -Now   show today's quote at once, even if it was already dismissed today.
param([switch]$Now)

$ErrorActionPreference = 'Stop'
$stamp = Join-Path $env:USERPROFILE '.claude\crab-quote-seen.txt'
$today = Get-Date -Format 'yyyy-MM-dd'

if (-not $Now) {
  # Not in the middle of the night, and only until today's quote has been dismissed.
  if ((Get-Date).Hour -lt 7) { return }
  if ((Test-Path $stamp) -and (Get-Content $stamp -TotalCount 1) -eq $today) { return }
}

$mutex = New-Object System.Threading.Mutex($false, 'Local\CrabCrewQuote')
try { $isMine = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $isMine = $true }
if (-not $isMine) { return }

$quotes = @(
  @('We suffer more often in imagination than in reality.', 'Seneca'),
  @('It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.', 'Seneca'),
  @('While we are postponing, life speeds by.', 'Seneca'),
  @('Waste no more time arguing about what a good man should be. Be one.', 'Marcus Aurelius'),
  @('First say to yourself what you would be; and then do what you have to do.', 'Epictetus'),
  @('No great thing is created suddenly.', 'Epictetus'),
  @('A journey of a thousand miles begins with a single step.', 'Laozi'),
  @('Drop by drop is the water pot filled.', 'The Dhammapada'),
  @('Fall seven times, stand up eight.', 'Japanese proverb'),
  @('Well done is better than well said.', 'Benjamin Franklin'),
  @('Little strokes fell great oaks.', 'Benjamin Franklin'),
  @('He that can have patience can have what he will.', 'Benjamin Franklin'),
  @('Diligence is the mother of good luck.', 'Benjamin Franklin'),
  @('If there is no struggle, there is no progress.', 'Frederick Douglass'),
  @('Nothing great was ever achieved without enthusiasm.', 'Ralph Waldo Emerson'),
  @('The only way to have a friend is to be one.', 'Ralph Waldo Emerson'),
  @('I am not afraid of storms, for I am learning how to sail my ship.', 'Louisa May Alcott'),
  @('Nothing in life is to be feared, it is only to be understood.', 'Marie Curie'),
  @('Genius is one percent inspiration and ninety-nine percent perspiration.', 'Thomas Edison'),
  @('Far and away the best prize that life offers is the chance to work hard at work worth doing.', 'Theodore Roosevelt'),
  @('Do what you can, with what you have, where you are.', 'Squire Bill Widener, quoted by Theodore Roosevelt'),
  @('In the fields of observation chance favors only the prepared mind.', 'Louis Pasteur'),
  @('Success is to be measured not so much by the position that one has reached in life as by the obstacles which he has overcome while trying to succeed.', 'Booker T. Washington'),
  @('I attribute my success to this: I never gave or took any excuse.', 'Florence Nightingale'),
  @('They can conquer who believe they can.', 'Virgil, translated by John Dryden'),
  @('Our doubts are traitors, and make us lose the good we oft might win by fearing to attempt.', 'William Shakespeare'),
  @('I am the master of my fate, I am the captain of my soul.', 'William Ernest Henley'),
  @('Seize the day, and put as little trust as you can in tomorrow.', 'Horace'),
  @('A man''s reach should exceed his grasp, or what''s a heaven for?', 'Robert Browning'),
  @('Perseverance is more prevailing than violence.', 'Plutarch')
)
# A new one each day, going round the list.
$pick = $quotes[[int]((Get-Date).Date - [datetime]'2026-01-01').TotalDays % $quotes.Count]

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
Add-Type -AssemblyName System.Windows.Forms

[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent" Topmost="True"
        ShowInTaskbar="False" ShowActivated="False" Width="496" SizeToContent="Height">
  <StackPanel Margin="8">
    <Border CornerRadius="18,18,0,0" Padding="26,16,20,22">
      <Border.Background>
        <LinearGradientBrush StartPoint="0,0" EndPoint="0,1">
          <GradientStop Color="#1F1E46" Offset="0"/>
          <GradientStop Color="#4A3160" Offset="0.65"/>
          <GradientStop Color="#E8906F" Offset="1"/>
        </LinearGradientBrush>
      </Border.Background>
      <StackPanel>
        <DockPanel>
          <Button x:Name="Close" DockPanel.Dock="Right" Content="&#x2715;" Background="Transparent" BorderThickness="0"
                  Foreground="#C9BFE0" FontSize="14" Cursor="Hand" ToolTip="Dismiss"/>
          <TextBlock x:Name="Head" FontFamily="Segoe UI" FontSize="13" FontWeight="SemiBold" Foreground="#FFC98B"/>
        </DockPanel>
        <TextBlock x:Name="Words" FontFamily="Georgia" FontSize="23" LineHeight="31" Foreground="#FFF6E8"
                   TextWrapping="Wrap" Margin="0,12,0,10"/>
        <TextBlock x:Name="Who" FontFamily="Segoe UI" FontSize="13" Foreground="#FFE3C4" TextWrapping="Wrap"/>
      </StackPanel>
    </Border>
    <Grid Height="84">
      <Canvas x:Name="Scene" SnapsToDevicePixels="True"/>
      <Button x:Name="Done" Content="Dismiss" HorizontalAlignment="Right" VerticalAlignment="Bottom" Margin="0,0,18,12"
              Cursor="Hand" Foreground="#FFF6E8" FontFamily="Segoe UI" FontSize="14" FontWeight="SemiBold">
        <Button.Template>
          <ControlTemplate TargetType="Button">
            <Border x:Name="Back" Background="#1F1E46" CornerRadius="15" Padding="24,6">
              <ContentPresenter/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="Back" Property="Background" Value="#4A3160"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Button.Template>
      </Button>
    </Grid>
  </StackPanel>
</Window>
'@
$window = [System.Windows.Markup.XamlReader]::Load((New-Object System.Xml.XmlNodeReader $xaml))
$window.FindName('Head').Text = 'Good ' + $(if ((Get-Date).Hour -lt 12) { 'morning' } elseif ((Get-Date).Hour -lt 18) { 'afternoon' } else { 'evening' }) + ' - ' + (Get-Date -Format 'dddd, MMMM d')
$window.FindName('Words').Text = [string][char]0x201C + $pick[0] + [char]0x201D
$window.FindName('Who').Text = [string][char]0x2014 + ' ' + $pick[1]

# The beach under the words: the sun coming up over the sea, and the crab on the sand.
$scene = $window.FindName('Scene')
[System.Windows.Media.RenderOptions]::SetEdgeMode($scene, 'Aliased')
function Add-Shape($shape, $x, $y, $w, $h, $color) {
  $shape.Width = $w
  $shape.Height = $h
  $shape.Fill = $color
  [System.Windows.Controls.Canvas]::SetLeft($shape, $x)
  [System.Windows.Controls.Canvas]::SetTop($shape, $y)
  [void]$scene.Children.Add($shape)
}
function Add-Box($x, $y, $w, $h, $color) { Add-Shape (New-Object System.Windows.Shapes.Rectangle) $x $y $w $h $color }

# Sky down to the horizon, then sea, then sand with round bottom corners.
Add-Box 0 0 480 28 '#E8906F'
# The sun, half above the water, built of 4 pixel rows.
foreach ($row in @(@(4, 24), @(8, 40), @(12, 52), @(16, 60), @(20, 64), @(24, 68))) {
  Add-Box (300 - $row[1] / 2) (28 - 28 + $row[0]) $row[1] 4 '#FFD36B'
}
Add-Box 0 28 480 28 '#2F6485'
foreach ($wave in @(@(280, 32, 40), @(288, 40, 24), @(296, 48, 12))) { Add-Box $wave[0] $wave[1] $wave[2] 4 '#FFD36B' }
foreach ($wave in @(@(20, 36, 28), @(140, 44, 36), @(204, 34, 20), @(372, 40, 32), @(440, 48, 24))) { Add-Box $wave[0] $wave[1] $wave[2] 4 '#7FB6C9' }
$sand = New-Object System.Windows.Shapes.Path
$sand.Data = [System.Windows.Media.Geometry]::Parse('M0,56 H480 V66 A18,18 0 0 1 462,84 H18 A18,18 0 0 1 0,66 Z')
$sand.Fill = '#F2D4A0'
[void]$scene.Children.Add($sand)
foreach ($grain in @(@(120, 68), @(164, 76), @(208, 64), @(252, 72), @(308, 66), @(96, 76))) { Add-Box $grain[0] $grain[1] 4 4 '#D9B47A' }

# The crab, 4 pixels to a square: o body, d shade, k eye, w eye shine.
$art = @(
  ' oo           oo ',
  'o  o         o  o',
  'oo o         o oo',
  ' ooo  w   w  ooo ',
  '  oo  k   k  oo  ',
  '   ooooooooooo   ',
  '   ooooooooooo   ',
  '   ooodddddooo   ',
  '    ddddddddd    ',
  '   d d     d d   ',
  '  d  d     d  d  '
)
$colors = @{ 'o' = '#D9603F'; 'd' = '#B4472D'; 'k' = '#1F1E46'; 'w' = '#FFF6E8' }
for ($y = 0; $y -lt $art.Count; $y++) {
  for ($x = 0; $x -lt $art[$y].Length; $x++) {
    $c = [string]$art[$y][$x]
    if ($colors.ContainsKey($c)) { Add-Box (28 + 4 * $x) (34 + 4 * $y) 4 4 $colors[$c] }
  }
}

$script:dismissed = $false
$dismiss = { $script:dismissed = $true; $window.Close() }
$window.FindName('Done').Add_Click($dismiss)
$window.FindName('Close').Add_Click($dismiss)

# The bottom right corner of the screen the mouse is on.
$area = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea
$unit = [System.Windows.SystemParameters]::PrimaryScreenWidth / [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width
$window.Add_SizeChanged({
  $window.Left = $area.Right * $unit - $window.ActualWidth - 8
  $window.Top = $area.Bottom * $unit - $window.ActualHeight - 8
})

# CRAB_SHOT saves a picture of the window, for checking the drawing.
if ($env:CRAB_SHOT) {
  $timer = New-Object System.Windows.Threading.DispatcherTimer
  $timer.Interval = [TimeSpan]::FromSeconds(1)
  $timer.Add_Tick({
    $timer.Stop()
    $shot = New-Object System.Windows.Media.Imaging.RenderTargetBitmap([int]$window.ActualWidth, [int]$window.ActualHeight, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
    $shot.Render($window.Content)
    $png = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
    $png.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($shot))
    $file = [System.IO.File]::Create($env:CRAB_SHOT)
    $png.Save($file)
    $file.Close()
    $window.Close()
  })
  $timer.Start()
}

[void]$window.ShowDialog()
if ($script:dismissed) {
  New-Item -ItemType Directory -Force (Split-Path $stamp) | Out-Null
  Set-Content -Path $stamp -Value $today
}
$mutex.ReleaseMutex()
